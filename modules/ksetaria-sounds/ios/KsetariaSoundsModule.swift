import AudioToolbox
import ExpoModulesCore
import Foundation

/*
 * The app's own short sounds (a button pressed, the portal's dive), played as
 * system sounds: at once, over whatever else is playing, and not at all with
 * the ringer on silent. They never touch the audio session, which a player
 * would: that dims music each time, and switches the microphone off while the
 * app listens.
 */
public class KsetariaSoundsModule: Module {
  private var sounds: [String: SystemSoundID] = [:]

  public func definition() -> ModuleDefinition {
    Name("KsetariaSounds")

    /** Gets a sound (a file:// URL, WAV or CAF, under 30 seconds) ready; false if it can't be played. */
    Function("load") { (name: String, url: URL) -> Bool in
      var loaded: SystemSoundID = 0
      guard AudioServicesCreateSystemSoundID(url as CFURL, &loaded) == kAudioServicesNoError else {
        return false
      }
      if let old = self.sounds.updateValue(loaded, forKey: name) {
        AudioServicesDisposeSystemSoundID(old)
      }
      return true
    }

    Function("play") { (name: String) in
      guard let sound = self.sounds[name] else { return }
      AudioServicesPlaySystemSound(sound)
    }

    OnDestroy {
      self.sounds.values.forEach { AudioServicesDisposeSystemSoundID($0) }
      self.sounds = [:]
    }
  }
}
