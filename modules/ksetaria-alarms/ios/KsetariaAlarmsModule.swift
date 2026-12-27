import AppIntents
import ExpoModulesCore
import Foundation
import SwiftUI
import UserNotifications

#if canImport(AlarmKit)
import AlarmKit
#endif

/*
 * Reminders as system alarms (AlarmKit, iOS 26+): each one rings at its time
 * on the lock screen, full screen, through silent mode, whether or not the app
 * is running, with Close (stop) and Snooze. Snooze runs SnoozeReminderAlarm
 * below: the alarm rings again 10 minutes after the reminder's own time (not
 * after the tap), and by 10 more while that is still past. Its record is then
 * marked `snoozed`, for the app to move the reminder's Remind at to match.
 *
 * Focus circles ring the same way (scheduleFocus), with no Snooze and no record.
 *
 * The system keeps only the alarm, so the module keeps a small record of which
 * reminder each alarm belongs to. `list` returns those records with the
 * alarm's current state; one whose alarm is gone after its time was closed.
 *
 * Before iOS 26 a reminder is an ordinary notification at its time instead
 * (its record says so): no Close or Snooze, tapping it opens the app, and
 * "gone" only means it has been shown. Focus circles have no such stand-in.
 */

/** A Focus circle's end: just a title and a time (see scheduleFocus). */
struct FocusAlarmOptions: Record {
  @Field var title: String = ""
  @Field var stopLabel: String = "Stop"
  /** When it rings, in milliseconds since 1970. */
  @Field var fireDate: Double = 0
}

struct ScheduleOptions: Record {
  @Field var reminderId: String = ""
  @Field var remindAt: String = ""
  @Field var title: String = ""
  /** When it rings, in milliseconds since 1970. */
  @Field var fireDate: Double = 0
  @Field var snoozeMinutes: Double = 10
  @Field var closeLabel: String = "Close"
  @Field var snoozeLabel: String = "Snooze"
}

#if canImport(AlarmKit)
@available(iOS 26.0, *)
struct ReminderAlarmMetadata: AlarmMetadata {}
#endif

public class KsetariaAlarmsModule: Module {
  private static let storeKey = "ksetaria.reminderAlarms"
  private var updatesTask: Task<Void, Never>?

  private static var hasAlarms: Bool {
    #if canImport(AlarmKit)
    if #available(iOS 26.0, *) { return true }
    #endif
    return false
  }

  public func definition() -> ModuleDefinition {
    Name("KsetariaAlarms")

    Events("onAlarmsChange")

    Function("isSupported") { () -> Bool in
      return Self.hasAlarms
    }

    /** How reminders reach the user with the app closed: "alarm" or "notification". */
    Function("delivery") { () -> String in
      return Self.hasAlarms ? "alarm" : "notification"
    }

    Function("authorizationState") { () -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) { return Self.describe(AlarmManager.shared.authorizationState) }
      #endif
      return Self.notificationAuthorization()
    }

    AsyncFunction("requestAuthorization") { () async throws -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        return Self.describe(try await AlarmManager.shared.requestAuthorization())
      }
      #endif
      _ = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
      return Self.notificationAuthorization()
    }

    /** Schedules one alarm and returns its id. */
    AsyncFunction("schedule") { (options: ScheduleOptions) async throws -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let manager = AlarmManager.shared
        if manager.authorizationState == .notDetermined {
          _ = try await manager.requestAuthorization()
        }
        guard manager.authorizationState == .authorized else {
          throw Exception(name: "AlarmsNotAuthorized", description: "Alarms are not allowed for Ksetaria")
        }
        let id = UUID()
        try await Self.scheduleAlarm(
          id: id,
          record: [
            "reminderId": options.reminderId,
            "remindAt": options.remindAt,
            "title": options.title,
            "fireDate": options.fireDate,
            "snoozeMinutes": options.snoozeMinutes,
            "closeLabel": options.closeLabel,
            "snoozeLabel": options.snoozeLabel,
          ]
        )
        return id.uuidString
      }
      #endif
      return try await Self.scheduleNotification(options)
    }

    /**
     * A Focus circle's end, rung like a reminder's alarm but with no Snooze,
     * and kept out of the reminders' records (`list` never shows it): the
     * Focus timer keeps its ids and takes it away with `stop`.
     */
    AsyncFunction("scheduleFocus") { (options: FocusAlarmOptions) async throws -> String in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        let manager = AlarmManager.shared
        if manager.authorizationState == .notDetermined {
          _ = try await manager.requestAuthorization()
        }
        guard manager.authorizationState == .authorized else {
          throw Exception(name: "AlarmsNotAuthorized", description: "Alarms are not allowed for Ksetaria")
        }
        let id = UUID()
        // The stop button is given as the reminders' is: the title-only form
        // needs iOS 26.1, and 26.1 on draws its own.
        let alert = AlarmPresentation.Alert(
          title: LocalizedStringResource(String.LocalizationValue(options.title)),
          stopButton: AlarmButton(
            text: LocalizedStringResource(String.LocalizationValue(options.stopLabel)),
            textColor: .white,
            systemImageName: "xmark"
          )
        )
        let attributes = AlarmAttributes<ReminderAlarmMetadata>(
          presentation: AlarmPresentation(alert: alert),
          metadata: ReminderAlarmMetadata(),
          tintColor: Color(red: 0.392, green: 0.455, blue: 0.545)
        )
        let configuration = AlarmManager.AlarmConfiguration<ReminderAlarmMetadata>(
          schedule: .fixed(Date(timeIntervalSince1970: options.fireDate / 1000)),
          attributes: attributes
        )
        _ = try await manager.schedule(id: id, configuration: configuration)
        Self.rememberFocus(id.uuidString)
        return id.uuidString
      }
      #endif
      throw Exception(name: "AlarmsUnsupported", description: "Alarms need iOS 26 or later")
    }

    /**
     * Takes away every Focus alarm still set. The app calls it as it starts:
     * a session lives only while the app runs, so any left were set by one
     * that was closed or killed, and would otherwise ring for nothing.
     */
    Function("clearFocus") { () in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        for id in Self.focusIds() {
          if let uuid = UUID(uuidString: id) {
            try? AlarmManager.shared.stop(id: uuid)
            try? AlarmManager.shared.cancel(id: uuid)
          }
        }
      }
      #endif
      UserDefaults.standard.removeObject(forKey: Self.focusKey)
    }

    /** Takes an alarm away (not ringing yet) and forgets it. */
    Function("cancel") { (id: String) in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *), let uuid = UUID(uuidString: id) {
        try? AlarmManager.shared.cancel(id: uuid)
      }
      #endif
      Self.forget(id)
    }

    /** Stops a ringing alarm (Close) and forgets it. */
    Function("stop") { (id: String) in
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *), let uuid = UUID(uuidString: id) {
        try? AlarmManager.shared.stop(id: uuid)
        try? AlarmManager.shared.cancel(id: uuid)
      }
      #endif
      Self.forget(id)
    }

    Function("forget") { (id: String) in
      Self.forget(id)
    }

    /** After a lock-screen Snooze: the record now follows the reminder's new Remind at. */
    Function("retag") { (id: String, remindAt: String) in
      var records = Self.readRecords()
      guard var record = records[id] else { return }
      record["remindAt"] = remindAt
      record.removeValue(forKey: "snoozed")
      records[id] = record
      Self.writeRecords(records)
    }

    /** The reminders' alarms: their records with the alarm's state, or "gone". */
    Function("list") { () -> [[String: Any]] in
      return Self.list()
    }

    OnStartObserving {
      #if canImport(AlarmKit)
      if #available(iOS 26.0, *) {
        self.updatesTask?.cancel()
        self.updatesTask = Task { [weak self] in
          for await _ in AlarmManager.shared.alarmUpdates {
            if Task.isCancelled { return }
            self?.sendEvent("onAlarmsChange", ["alarms": Self.list()])
          }
        }
      }
      #endif
    }

    OnStopObserving {
      self.updatesTask?.cancel()
      self.updatesTask = nil
    }
  }

  // --- Alarms ----------------------------------------------------------------

  #if canImport(AlarmKit)
  /** Schedules the alarm a record describes, at its fireDate, and keeps the record. */
  @available(iOS 26.0, *)
  static func scheduleAlarm(id: UUID, record: [String: Any]) async throws {
    let title = record["title"] as? String ?? ""
    let closeLabel = record["closeLabel"] as? String ?? "Close"
    let snoozeLabel = record["snoozeLabel"] as? String ?? "Snooze"
    let fireDate = record["fireDate"] as? Double ?? 0
    let grey = Color(red: 0.392, green: 0.455, blue: 0.545)
    let alert = AlarmPresentation.Alert(
      title: LocalizedStringResource(String.LocalizationValue(title)),
      stopButton: AlarmButton(
        text: LocalizedStringResource(String.LocalizationValue(closeLabel)),
        textColor: .white,
        systemImageName: "xmark"
      ),
      secondaryButton: AlarmButton(
        text: LocalizedStringResource(String.LocalizationValue(snoozeLabel)),
        textColor: .white,
        systemImageName: "zzz"
      ),
      secondaryButtonBehavior: .custom
    )
    let attributes = AlarmAttributes<ReminderAlarmMetadata>(
      presentation: AlarmPresentation(alert: alert),
      metadata: ReminderAlarmMetadata(),
      tintColor: grey
    )
    let configuration = AlarmManager.AlarmConfiguration<ReminderAlarmMetadata>(
      schedule: .fixed(Date(timeIntervalSince1970: fireDate / 1000)),
      attributes: attributes,
      secondaryIntent: SnoozeReminderAlarm(alarmId: id.uuidString)
    )
    _ = try await AlarmManager.shared.schedule(id: id, configuration: configuration)
    var records = readRecords()
    records[id.uuidString] = record
    writeRecords(records)
  }

  /**
   * Snooze from the lock screen: stops this alarm and sets a new one 10 minutes
   * after the reminder's time (stepping on by 10 while that is past). The old
   * record goes, so the app doesn't take its end for a Close.
   */
  @available(iOS 26.0, *)
  static func snooze(_ id: String) async throws {
    guard let uuid = UUID(uuidString: id) else { return }
    try? AlarmManager.shared.stop(id: uuid)
    try? AlarmManager.shared.cancel(id: uuid)
    guard var record = readRecords()[id] else { return }
    forget(id)
    let step = max(1, record["snoozeMinutes"] as? Double ?? 10) * 60_000
    let now = Date().timeIntervalSince1970 * 1000
    var next = (record["fireDate"] as? Double ?? now) + step
    while next <= now { next += step }
    record["fireDate"] = next
    record["snoozed"] = true
    try await scheduleAlarm(id: UUID(), record: record)
  }
  #endif

  // --- Notifications (before iOS 26) --------------------------------------------

  private static func scheduleNotification(_ options: ScheduleOptions) async throws -> String {
    guard notificationAuthorization() == "authorized" else {
      throw Exception(
        name: "AlarmsNotAuthorized", description: "Notifications are not allowed for Ksetaria")
    }
    let id = UUID().uuidString
    let content = UNMutableNotificationContent()
    content.title = options.title
    content.body = "Reminder"
    content.sound = .default
    // The moment itself, wherever the phone is by then.
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: "UTC") ?? .current
    var time = calendar.dateComponents(
      [.year, .month, .day, .hour, .minute, .second],
      from: Date(timeIntervalSince1970: options.fireDate / 1000)
    )
    time.calendar = calendar
    time.timeZone = calendar.timeZone
    try await UNUserNotificationCenter.current().add(
      UNNotificationRequest(
        identifier: id,
        content: content,
        trigger: UNCalendarNotificationTrigger(dateMatching: time, repeats: false)
      )
    )
    var records = readRecords()
    records[id] = [
      "reminderId": options.reminderId,
      "remindAt": options.remindAt,
      "title": options.title,
      "fireDate": options.fireDate,
      "snoozeMinutes": options.snoozeMinutes,
      "notification": true,
    ]
    writeRecords(records)
    return id
  }

  /** Notifications answer on a queue of their own; the app asks and waits a moment for it. */
  private static func waitFor<T>(_ fallback: T, _ ask: (@escaping (T) -> Void) -> Void) -> T {
    let done = DispatchSemaphore(value: 0)
    let lock = NSLock()
    var answer = fallback
    ask { value in
      lock.withLock { answer = value }
      done.signal()
    }
    _ = done.wait(timeout: .now() + 1)
    return lock.withLock { answer }
  }

  private static func notificationAuthorization() -> String {
    waitFor("notDetermined") { answer in
      UNUserNotificationCenter.current().getNotificationSettings { settings in
        switch settings.authorizationStatus {
        case .notDetermined: answer("notDetermined")
        case .denied: answer("denied")
        default: answer("authorized")
        }
      }
    }
  }

  private static func pendingNotifications() -> [String] {
    waitFor([]) { answer in
      UNUserNotificationCenter.current().getPendingNotificationRequests { requests in
        answer(requests.map(\.identifier))
      }
    }
  }

  // --- Records ---------------------------------------------------------------

  static func readRecords() -> [String: [String: Any]] {
    (UserDefaults.standard.dictionary(forKey: storeKey) as? [String: [String: Any]]) ?? [:]
  }

  static func writeRecords(_ records: [String: [String: Any]]) {
    UserDefaults.standard.set(records, forKey: storeKey)
  }

  static func forget(_ id: String) {
    // Any notification for it goes too, waiting or shown: also one set before
    // an update to iOS 26, which would come on top of the new alarm.
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: [id])
    center.removeDeliveredNotifications(withIdentifiers: [id])
    var records = readRecords()
    records.removeValue(forKey: id)
    writeRecords(records)
    UserDefaults.standard.set(focusIds().filter { $0 != id }, forKey: focusKey)
  }

  // --- Focus alarms: just their ids, to take away any a closed app left ---

  private static let focusKey = "ksetaria.focusAlarms"

  static func focusIds() -> [String] {
    UserDefaults.standard.stringArray(forKey: focusKey) ?? []
  }

  static func rememberFocus(_ id: String) {
    UserDefaults.standard.set(focusIds() + [id], forKey: focusKey)
  }

  private static func list() -> [[String: Any]] {
    var states: [String: String] = [:]
    #if canImport(AlarmKit)
    if #available(iOS 26.0, *), let alarms = try? AlarmManager.shared.alarms {
      for alarm in alarms {
        states[alarm.id.uuidString] = describe(alarm.state)
      }
    }
    #endif
    let records = readRecords()
    // Once the phone has alarms, a notification from before counts as gone, so
    // the app takes it away and sets an alarm in its place.
    if !hasAlarms, !records.isEmpty {
      for id in pendingNotifications() { states[id] = "scheduled" }
    }
    return records.map { id, record in
      var entry = record
      entry["id"] = id
      entry["state"] = states[id] ?? "gone"
      return entry
    }
  }

  #if canImport(AlarmKit)
  @available(iOS 26.0, *)
  private static func describe(_ state: AlarmManager.AuthorizationState) -> String {
    switch state {
    case .authorized: return "authorized"
    case .denied: return "denied"
    case .notDetermined: return "notDetermined"
    @unknown default: return "notDetermined"
    }
  }

  @available(iOS 26.0, *)
  private static func describe(_ state: Alarm.State) -> String {
    switch state {
    case .scheduled: return "scheduled"
    case .countdown: return "countdown"
    case .paused: return "paused"
    case .alerting: return "alerting"
    @unknown default: return "scheduled"
    }
  }
  #endif
}

#if canImport(AlarmKit)
/** A ringing reminder's Snooze button (see KsetariaAlarmsModule.snooze). */
@available(iOS 26.0, *)
struct SnoozeReminderAlarm: LiveActivityIntent {
  static var title: LocalizedStringResource = "Snooze Reminder"
  static var isDiscoverable = false

  @Parameter(title: "Alarm")
  var alarmId: String

  init() {}

  init(alarmId: String) {
    self.alarmId = alarmId
  }

  func perform() async throws -> some IntentResult {
    try await KsetariaAlarmsModule.snooze(alarmId)
    return .result()
  }
}
#endif
