Pod::Spec.new do |s|
  s.name           = 'KsetariaAlarms'
  s.version        = '1.0.0'
  s.summary        = 'Reminder alarms through AlarmKit'
  s.description    = 'Schedules In-App reminders as system alarms (AlarmKit, iOS 26+), or as notifications before it.'
  s.author         = ''
  s.homepage       = 'https://ksetaria.com'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'

  # AlarmKit exists from iOS 26; older systems run without it.
  s.weak_frameworks = 'AlarmKit'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
