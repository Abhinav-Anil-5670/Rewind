Pod::Spec.new do |s|
  s.name = 'RewindFolder'
  s.version = '1.0.0'
  s.summary = 'Security-scoped read access to the selected Rewind music folder'
  s.author = 'Rewind'
  s.homepage = 'https://docs.expo.dev/modules/overview/'
  s.license = { :type => 'Proprietary' }
  s.platform = :ios, '16.4'
  s.source = { :path => '.' }
  s.static_framework = true
  s.swift_version = '5.9'
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
end
