import ExpoModulesCore
import UIKit

private final class TabBarLongPressHandler: NSObject, UIGestureRecognizerDelegate {
  private weak var attachedTabBar: UITabBar?
  private var recognizer: UILongPressGestureRecognizer?
  private var retryWorkItem: DispatchWorkItem?
  var onLongPress: ((Int) -> Void)?

  func attach(retriesRemaining: Int = 12) {
    assert(Thread.isMainThread)
    retryWorkItem?.cancel()
    retryWorkItem = nil

    guard let tabBar = findActiveTabBar() else {
      if retriesRemaining > 0 {
        let work = DispatchWorkItem { [weak self] in
          self?.attach(retriesRemaining: retriesRemaining - 1)
        }
        retryWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25, execute: work)
      }
      return
    }

    if attachedTabBar === tabBar, let existing = recognizer, existing.view === tabBar {
      return
    }

    detach()

    let longPress = UILongPressGestureRecognizer(
      target: self,
      action: #selector(handleLongPress(_:))
    )
    longPress.minimumPressDuration = 0.45
    longPress.allowableMovement = 12
    // Keep taps and iOS 26 Liquid Glass horizontal drag-to-scrub untouched.
    longPress.cancelsTouchesInView = false
    longPress.delaysTouchesBegan = false
    longPress.delaysTouchesEnded = false
    longPress.delegate = self

    tabBar.addGestureRecognizer(longPress)
    attachedTabBar = tabBar
    recognizer = longPress
  }

  func detach() {
    assert(Thread.isMainThread)
    retryWorkItem?.cancel()
    retryWorkItem = nil
    if let existing = recognizer {
      existing.view?.removeGestureRecognizer(existing)
    }
    recognizer = nil
    attachedTabBar = nil
  }

  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer
  ) -> Bool {
    return true
  }

  @objc private func handleLongPress(_ gesture: UILongPressGestureRecognizer) {
    guard gesture.state == .began, let tabBar = gesture.view as? UITabBar else {
      return
    }
    guard let items = tabBar.items, items.count >= 2 else {
      return
    }

    let point = gesture.location(in: tabBar)
    guard let index = resolveTabIndex(at: point, in: tabBar, itemCount: items.count) else {
      return
    }
    onLongPress?(index)
  }

  private func resolveTabIndex(at point: CGPoint, in tabBar: UITabBar, itemCount: Int) -> Int? {
    // 1. Prefer direct hit-testing against rendered tab button subviews when exposed.
    var buttonFrames: [CGRect] = []
    collectTabButtonFrames(in: tabBar, relativeTo: tabBar, out: &buttonFrames)
    if buttonFrames.count == itemCount {
      let sorted = buttonFrames.sorted { $0.midX < $1.midX }
      for (idx, frame) in sorted.enumerated() {
        if frame.insetBy(dx: -4, dy: -6).contains(point) {
          return tabBar.effectiveUserInterfaceLayoutDirection == .rightToLeft
            ? (itemCount - 1 - idx)
            : idx
        }
      }
    }

    // 2. Fallback for iOS 26 floating glass capsule where internal button classes
    // may differ: map across the active platter/capsule horizontal bounds.
    let capsuleRect = findCapsuleRect(in: tabBar)
    // Skip when the tab bar is scroll-minimized into a narrow collapsed pill.
    guard capsuleRect.width >= 200 else {
      return nil
    }
    guard point.x >= capsuleRect.minX - 8, point.x <= capsuleRect.maxX + 8 else {
      return nil
    }

    let slotWidth = capsuleRect.width / CGFloat(itemCount)
    guard slotWidth > 0 else { return nil }
    let raw = Int(floor((point.x - capsuleRect.minX) / slotWidth))
    let clamped = max(0, min(itemCount - 1, raw))
    return tabBar.effectiveUserInterfaceLayoutDirection == .rightToLeft
      ? (itemCount - 1 - clamped)
      : clamped
  }

  private func collectTabButtonFrames(in view: UIView, relativeTo root: UIView, out: inout [CGRect]) {
    for subview in view.subviews {
      guard !subview.isHidden, subview.alpha > 0.01 else { continue }
      let className = NSStringFromClass(type(of: subview))
      if className.contains("TabBarButton") || className.contains("TabButton") {
        let frame = subview.convert(subview.bounds, to: root)
        if frame.width > 16, frame.height > 16 {
          out.append(frame)
          continue
        }
      }
      collectTabButtonFrames(in: subview, relativeTo: root, out: &out)
    }
  }

  private func findCapsuleRect(in tabBar: UITabBar) -> CGRect {
    let totalW = tabBar.bounds.width
    var best = tabBar.bounds
    for subview in tabBar.subviews {
      guard !subview.isHidden, subview.alpha > 0.01 else { continue }
      let frame = subview.frame
      // On iOS 26 floating UITabBar, the platter view sits inset horizontally
      // inside tabBar.bounds while spanning most of the bar width.
      if frame.width >= 200, frame.width < totalW - 4, frame.height >= 36 {
        if best == tabBar.bounds || frame.width > best.width {
          best = frame
        }
      }
    }
    return best
  }

  private func findActiveTabBar() -> UITabBar? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let windows = scenes
      .flatMap { $0.windows }
      .sorted { ($0.isKeyWindow ? 0 : 1) < ($1.isKeyWindow ? 0 : 1) }

    for window in windows {
      if let root = window.rootViewController, let found = findTabBar(in: root) {
        return found
      }
      if let found = findTabBarView(in: window) {
        return found
      }
    }
    return nil
  }

  private func findTabBar(in vc: UIViewController) -> UITabBar? {
    if let tabController = vc as? UITabBarController {
      let bar = tabController.tabBar
      if !bar.isHidden, bar.window != nil, (bar.items?.count ?? 0) >= 2 {
        return bar
      }
    }
    if let presented = vc.presentedViewController, let found = findTabBar(in: presented) {
      return found
    }
    for child in vc.children {
      if let found = findTabBar(in: child) {
        return found
      }
    }
    return nil
  }

  private func findTabBarView(in view: UIView) -> UITabBar? {
    if let bar = view as? UITabBar, !bar.isHidden, bar.window != nil, (bar.items?.count ?? 0) >= 2 {
      return bar
    }
    for subview in view.subviews {
      if let found = findTabBarView(in: subview) {
        return found
      }
    }
    return nil
  }
}

public final class CbhTabBarLongPressModule: Module {
  private let handler = TabBarLongPressHandler()

  public func definition() -> ModuleDefinition {
    Name("CbhTabBarLongPress")
    Events("onTabBarLongPress")

    OnCreate {
      self.handler.onLongPress = { [weak self] index in
        self?.sendEvent("onTabBarLongPress", ["index": index])
      }
    }

    OnDestroy {
      DispatchQueue.main.async {
        self.handler.detach()
      }
    }

    Function("attach") { () -> Void in
      DispatchQueue.main.async {
        self.handler.attach()
      }
    }

    Function("detach") { () -> Void in
      DispatchQueue.main.async {
        self.handler.detach()
      }
    }

    Function("hasNativeTabTransition") { () -> Bool in
      guard let cls = NSClassFromString("RNSTabBarController") else {
        return false
      }
      return cls.instancesRespond(
        to: #selector(UITabBarControllerDelegate.tabBarController(_:animationControllerForTransitionFrom:to:))
      )
    }
  }
}
