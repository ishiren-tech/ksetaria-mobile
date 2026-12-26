
// MARK: - The familiar (plugins/widgetFamiliar.swift)

/// Qurinoa, floating and blinking: `familiar({ pixel })` on an empty view.
///
/// WidgetKit draws a widget once and only keeps its timers ticking, so each pose
/// is masked by timers in fonts that are a solid square for some seconds and
/// blank for the rest (scripts/make-mask-font.js), set off by part of a second
/// for the blink. Timers cost a widget drawing time: keep the poses few.
private struct FamiliarModifier: ViewModifier {
  /// Her pictures' size, and how much higher she floats, in pixels of her art.
  static let columns: CGFloat = 38
  static let rows: CGFloat = 50
  static let rise: CGFloat = 4
  /// How long a pose stays on into the next, in seconds: timers can be a frame
  /// or two late, and she would flash off between them.
  static let linger = 0.05

  /// The size of a pixel of her art, in points.
  let pixel: CGFloat

  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.isLuminanceReduced) private var luminanceReduced

  private var width: CGFloat { Self.columns * pixel }
  private var height: CGFloat { (Self.rows + Self.rise) * pixel }

  func body(content: Content) -> some View {
    ZStack {
      // An always-on display stops timers' seconds, which would hide her.
      if reduceMotion || luminanceReduced {
        pose("QurinoaOpen", up: 0)
      } else {
        // A second idle, a second floating.
        pose("QurinoaOpen", up: 0).mask { shown(from: 0) }
        pose("QurinoaOpen", up: Self.rise).mask { shown(from: 1) }
        // The blink covers her open eyes, halfway through every other idle: from
        // 0.4 to 0.6 of every four seconds.
        pose("QurinoaClosed", up: 0).mask { twoOfFour(from: 0.4).mask { twoOfFour(from: -1.4) } }
      }
    }
    .frame(width: width, height: height)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Qurinoa")
  }

  private func pose(_ name: String, up: CGFloat) -> some View {
    picture(name)
      .frame(width: width, height: Self.rows * pixel)
      .offset(y: (Self.rise - up) * pixel)
      .frame(width: width, height: height, alignment: .top)
  }

  @ViewBuilder
  private func picture(_ name: String) -> some View {
    if let image = UIImage(named: name) {
      let art = Image(uiImage: image).resizable().interpolation(.none)
      if #available(iOS 18.0, *) {
        // In the Clear and Tinted Home Screen styles she keeps her colours.
        art.widgetAccentedRenderingMode(.fullColor)
      } else {
        art
      }
    }
  }

  /// Solid for a second of every two, from this one, and a moment longer.
  private func shown(from start: Double) -> some View {
    ZStack {
      solid("KsetariaSwitch", from: start)
      solid("KsetariaSwitch", from: start + Self.linger)
    }
  }

  private func twoOfFour(from start: Double) -> some View {
    solid("KsetariaMask", from: start)
  }

  /// A square that a font shows for its first seconds, counted from this one.
  private func solid(_ font: String, from second: Double) -> some View {
    // The same for every timer and widget, and long past, as timers count down to a later date.
    let now = Date().timeIntervalSinceReferenceDate
    let start = Date(timeIntervalSinceReferenceDate: (now / 60).rounded(.down) * 60 - 3600 + second)
    // Only the seconds, a square as wide as the text is high: the rest is
    // clipped off to the left.
    return Text(start, style: .timer)
      .font(.custom("\(font)-Regular", fixedSize: height))
      .environment(\.locale, Locale(identifier: "en_US_POSIX"))
      .multilineTextAlignment(.trailing)
      .lineLimit(1)
      .frame(width: height * 10, height: height, alignment: .trailing)
      .frame(width: width, height: height, alignment: .trailing)
      .clipped()
  }
}

private func registerFamiliar() {
  ViewModifierRegistry.register("familiar") { params, _, _ in
    FamiliarModifier(
      pixel: (params["pixel"] as? NSNumber).map { CGFloat(truncating: $0) } ?? 1
    )
  }
}
