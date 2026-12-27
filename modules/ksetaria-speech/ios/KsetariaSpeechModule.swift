import AVFoundation
import ExpoModulesCore
import Foundation
import Speech
import UIKit

/*
 * Listening for the familiar: the microphone, transcribed on the device by the
 * Speech framework, for as long as the app keeps it on (only while the app is
 * on screen; iOS lets no app but Siri listen with the phone locked).
 *
 * What is heard comes in segments: each one's words are sent as they firm up
 * (`onTranscript`, isFinal false), and once nothing new has been heard for a
 * moment the segment is sent as final and a fresh one begins. The app looks in
 * them for "Qurinoa" and what is said after it.
 *
 * While it listens the audio session is play-and-record through the speaker,
 * so the familiar's voice still plays, loud, over it.
 *
 * The moment the app leaves the screen the microphone is turned off here,
 * natively, not left to JavaScript, which iOS may pause first: a microphone
 * left on keeps the app in the Dynamic Island. The app starts it again when
 * it is back on screen.
 */

struct StartOptions: Record {
  /** Words to listen out for that a dictionary wouldn't know, such as the familiar's name. */
  @Field var contextualStrings: [String] = []
  /** How long a pause ends what is being said, in milliseconds. */
  @Field var silenceMs: Double = 1200
  @Field var locale: String = "en-US"
}

public class KsetariaSpeechModule: Module {
  private let engine = AVAudioEngine()
  private var recognizer: SFSpeechRecognizer?
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private let requestLock = NSLock()

  private var contextualStrings: [String] = []
  private var silence: TimeInterval = 1.2
  private var active = false
  /** Bumped for every segment: results from an older one are ignored. */
  private var generation = 0
  private var heard = ""
  private var silenceTimer: Timer?
  private var restartWork: DispatchWorkItem?
  private var failures = 0
  private var observers: [NSObjectProtocol] = []
  /** When the microphone last delivered sound; watched, so a cut-off mic is restarted. */
  private var lastBuffer = Date()
  private var watchdog: Timer?

  public func definition() -> ModuleDefinition {
    Name("KsetariaSpeech")

    Events("onTranscript", "onStateChange", "onError")

    Function("isAvailable") { () -> Bool in
      SFSpeechRecognizer(locale: Locale(identifier: "en-US")) != nil
    }

    /** "granted" only when both speech recognition and the microphone are allowed. */
    Function("permissionState") { () -> String in
      Self.permissionState()
    }

    AsyncFunction("requestPermissions") { () async -> String in
      let speech: SFSpeechRecognizerAuthorizationStatus = await withCheckedContinuation { done in
        SFSpeechRecognizer.requestAuthorization { done.resume(returning: $0) }
      }
      guard speech == .authorized else { return "denied" }
      let mic: Bool
      if #available(iOS 17.0, *) {
        mic = await AVAudioApplication.requestRecordPermission()
      } else {
        mic = await withCheckedContinuation { done in
          AVAudioSession.sharedInstance().requestRecordPermission { done.resume(returning: $0) }
        }
      }
      return mic ? "granted" : "denied"
    }

    Function("isActive") { () -> Bool in
      self.active
    }

    AsyncFunction("start") { (options: StartOptions) throws in
      try self.start(options)
    }.runOnQueue(.main)

    AsyncFunction("stop") {
      self.stop()
    }.runOnQueue(.main)

    /** Drops what has been heard so far and starts a fresh segment (after the familiar spoke). */
    AsyncFunction("reset") {
      guard self.active else { return }
      self.beginSegment()
    }.runOnQueue(.main)

    OnDestroy {
      DispatchQueue.main.async { self.stop() }
    }
  }

  // --- Permissions -------------------------------------------------------------

  private static func permissionState() -> String {
    let speech = SFSpeechRecognizer.authorizationStatus()
    if speech == .denied || speech == .restricted { return "denied" }
    let mic: String
    if #available(iOS 17.0, *) {
      switch AVAudioApplication.shared.recordPermission {
      case .granted: mic = "granted"
      case .denied: mic = "denied"
      default: mic = "undetermined"
      }
    } else {
      switch AVAudioSession.sharedInstance().recordPermission {
      case .granted: mic = "granted"
      case .denied: mic = "denied"
      default: mic = "undetermined"
      }
    }
    if mic == "denied" { return "denied" }
    return speech == .authorized && mic == "granted" ? "granted" : "undetermined"
  }

  // --- Listening ---------------------------------------------------------------

  private func start(_ options: StartOptions) throws {
    contextualStrings = options.contextualStrings
    silence = max(0.4, options.silenceMs / 1000)
    if active { return }
    // Never from the background: the app starts it again once it is on screen.
    guard UIApplication.shared.applicationState == .active else { return }
    guard Self.permissionState() == "granted" else {
      throw Exception(name: "SpeechNotAllowed", description: "Speech recognition or the microphone is not allowed")
    }
    guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: options.locale)) else {
      throw Exception(name: "SpeechUnavailable", description: "Speech recognition is not available for \(options.locale)")
    }
    self.recognizer = recognizer

    try startAudio()
    active = true
    failures = 0
    observe()
    startWatchdog()
    beginSegment()
    sendEvent("onStateChange", ["listening": true])
  }

  private func startAudio() throws {
    let session = AVAudioSession.sharedInstance()
    // Play and record, through the speaker (not the earpiece), alongside other audio.
    try session.setCategory(
      .playAndRecord,
      mode: .default,
      options: [.defaultToSpeaker, .allowBluetoothA2DP, .mixWithOthers]
    )
    // iOS silences every vibration in the app while its microphone is on,
    // unless it is asked not to. Listening works without it, so never fail for it.
    try? session.setAllowHapticsAndSystemSoundsDuringRecording(true)
    try session.setActive(true)

    let input = engine.inputNode
    input.removeTap(onBus: 0)
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else {
      throw Exception(name: "NoMicrophone", description: "No microphone input is available")
    }
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
      guard let self else { return }
      self.requestLock.lock()
      let request = self.request
      self.lastBuffer = Date()
      self.requestLock.unlock()
      request?.append(buffer)
    }
    engine.prepare()
    try engine.start()
    requestLock.lock()
    lastBuffer = Date()
    requestLock.unlock()
  }

  /**
   * Another part of the app (the familiar's voice player) can switch the audio
   * session off, which stops the microphone without a word: when no sound has
   * come for a while, it is started again.
   */
  private func startWatchdog() {
    watchdog?.invalidate()
    watchdog = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
      guard let self, self.active else { return }
      guard UIApplication.shared.applicationState == .active else {
        self.stop()
        return
      }
      self.requestLock.lock()
      let quiet = Date().timeIntervalSince(self.lastBuffer)
      self.requestLock.unlock()
      if quiet > 2.0 || !self.engine.isRunning {
        self.resumeAudio()
      }
    }
  }

  private func stop() {
    restartWork?.cancel()
    restartWork = nil
    silenceTimer?.invalidate()
    silenceTimer = nil
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers = []
    watchdog?.invalidate()
    watchdog = nil
    endSegment()
    if engine.isRunning { engine.stop() }
    engine.inputNode.removeTap(onBus: 0)
    let wasActive = active
    active = false
    heard = ""
    if wasActive {
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
      sendEvent("onStateChange", ["listening": false])
    }
  }

  private func endSegment() {
    generation += 1
    task?.cancel()
    task = nil
    requestLock.lock()
    request?.endAudio()
    request = nil
    requestLock.unlock()
  }

  /** A fresh segment: a new recognition request fed by the same microphone tap. */
  private func beginSegment() {
    endSegment()
    silenceTimer?.invalidate()
    silenceTimer = nil
    heard = ""
    guard active, let recognizer else { return }

    let request = SFSpeechAudioBufferRecognitionRequest()
    request.shouldReportPartialResults = true
    request.contextualStrings = contextualStrings
    request.taskHint = .dictation
    if recognizer.supportsOnDeviceRecognition {
      request.requiresOnDeviceRecognition = true
    }
    requestLock.lock()
    self.request = request
    requestLock.unlock()

    let segment = generation
    task = recognizer.recognitionTask(with: request) { [weak self] result, error in
      DispatchQueue.main.async {
        guard let self, self.active, segment == self.generation else { return }
        if let result {
          let text = result.bestTranscription.formattedString
          if text != self.heard {
            self.heard = text
            self.failures = 0
            self.sendEvent("onTranscript", ["text": text, "isFinal": false])
            self.armSilenceTimer()
          }
          if result.isFinal {
            self.finishSegment()
            return
          }
        }
        if error != nil {
          // Mostly "no speech heard": start over, a little later each time it keeps failing.
          if !self.heard.isEmpty {
            self.finishSegment()
          } else {
            self.failures += 1
            self.restartSoon()
          }
        }
      }
    }
  }

  private func armSilenceTimer() {
    silenceTimer?.invalidate()
    silenceTimer = Timer.scheduledTimer(withTimeInterval: silence, repeats: false) { [weak self] _ in
      self?.finishSegment()
    }
  }

  /** What was said, as said: sent as final, then listening goes on afresh. */
  private func finishSegment() {
    let text = heard.trimmingCharacters(in: .whitespacesAndNewlines)
    if !text.isEmpty {
      sendEvent("onTranscript", ["text": text, "isFinal": true])
    }
    beginSegment()
  }

  private func restartSoon() {
    endSegment()
    restartWork?.cancel()
    let delay = min(5.0, 0.3 * Double(failures))
    let work = DispatchWorkItem { [weak self] in
      guard let self, self.active else { return }
      self.beginSegment()
    }
    restartWork = work
    DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
  }

  // --- Interruptions -----------------------------------------------------------

  /** A call, Siri, or another app taking the audio: picked up again once it is given back. */
  private func observe() {
    let center = NotificationCenter.default
    // Leaving the screen (home, app switcher, Control Center, lock) ends listening.
    for name in [
      UIApplication.willResignActiveNotification, UIApplication.didEnterBackgroundNotification,
    ] {
      observers.append(
        center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
          self?.stop()
        })
    }
    observers.append(
      center.addObserver(
        forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
      ) { [weak self] note in
        guard let self, self.active,
          let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
          let type = AVAudioSession.InterruptionType(rawValue: raw)
        else { return }
        if type == .ended { self.resumeAudio() }
      })
    observers.append(
      center.addObserver(
        forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main
      ) { [weak self] _ in
        guard let self, self.active else { return }
        self.resumeAudio()
      })
  }

  private func resumeAudio() {
    guard UIApplication.shared.applicationState == .active else { return stop() }
    if engine.isRunning { engine.stop() }
    do {
      try startAudio()
      beginSegment()
    } catch {
      // Tried again by the watchdog in a moment (during a phone call, until it ends).
      requestLock.lock()
      lastBuffer = Date()
      requestLock.unlock()
      sendEvent("onError", ["message": error.localizedDescription])
    }
  }
}
