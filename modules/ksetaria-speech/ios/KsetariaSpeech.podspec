Pod::Spec.new do |s|
  s.name           = 'KsetariaSpeech'
  s.version        = '1.0.0'
  s.summary        = 'On-device speech recognition for talking to the familiar'
  s.description    = 'Listens through the microphone and transcribes on the device (Speech framework), for the "Hey Qurinoa" wake phrase.'
  s.author         = ''
  s.homepage       = 'https://ksetaria.com'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Speech', 'AVFoundation'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
