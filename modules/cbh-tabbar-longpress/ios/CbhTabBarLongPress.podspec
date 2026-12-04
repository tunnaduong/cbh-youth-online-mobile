Pod::Spec.new do |s|
  s.name           = 'CbhTabBarLongPress'
  s.version        = '1.0.0'
  s.summary        = 'Simultaneous long-press detector for iOS native UITabBar items'
  s.description    = 'Attaches a non-blocking UILongPressGestureRecognizer to UITabBar so Home (feedback) and Profile (account switcher) long-press work alongside iOS 26 Liquid Glass.'
  s.license        = 'MIT'
  s.author         = 'CBH Youth Online'
  s.homepage       = 'https://chuyenbienhoa.com'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'UIKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,swift}"
end
