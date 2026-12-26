import AudioToolbox
import ExpoModulesCore
import Foundation

/*
 * The sound of a button being pressed, played as a system sound: at once, over
 * whatever else is playing, and not at all with the ringer on silent. It never
 * touches the audio session, which a player would: that dims music on every
 * press, and switches the microphone off while the app listens.
 */
public class KsetariaSoundsModule: Module {
  private var press: SystemSoundID = 0

  public func definition() -> ModuleDefinition {
    Name("KsetariaSounds")

    /** Gets the sound (a file:// URL, WAV or CAF) ready; false if it can't be played. */
    Function("loadPress") { (url: URL) -> Bool in
      var loaded: SystemSoundID = 0
      guard AudioServicesCreateSystemSoundID(url as CFURL, &loaded) == kAudioServicesNoError else {
        return false
      }
      self.unload()
      self.press = loaded
      return true
    }

    Function("playPress") {
      guard self.press != 0 else { return }
      AudioServicesPlaySystemSound(self.press)
    }

    OnDestroy {
      self.unload()
    }
  }

  private func unload() {
    guard press != 0 else { return }
    AudioServicesDisposeSystemSoundID(press)
    press = 0
  }
}
