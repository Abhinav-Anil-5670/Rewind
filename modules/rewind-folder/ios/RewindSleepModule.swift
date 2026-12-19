import AVFoundation
import ExpoModulesCore

public final class RewindSleepModule: Module {
  private weak var player: AVQueuePlayer?
  private var expiry: DispatchWorkItem?
  private var endObserver: NSObjectProtocol?
  private var itemObservation: NSKeyValueObservation?
  private var token = 0

  private func clear() {
    expiry?.cancel()
    expiry = nil
    itemObservation?.invalidate()
    itemObservation = nil
    if let observer = endObserver {
      NotificationCenter.default.removeObserver(observer)
      if player?.actionAtItemEnd == .pause { player?.actionAtItemEnd = .advance }
    }
    endObserver = nil
    player = nil
    token = 0
  }

  private func finish(_ id: Int, skipped: Bool = false) {
    guard token == id else { return }
    clear()
    sendEvent("expired", ["token": id, "skipped": skipped])
  }

  private func arm(_ queue: AVQueuePlayer, _ until: Double, _ id: Int) {
    clear()
    token = id
    player = queue
    if until > 0 {
      let task = DispatchWorkItem { [weak self, weak queue] in
        guard let self, self.token == id else { return }
        if queue?.timeControlStatus != .paused { queue?.pause() }
        self.finish(id)
      }
      expiry = task
      let remaining = max(0, until / 1000 - Date().timeIntervalSince1970)
      DispatchQueue.main.asyncAfter(wallDeadline: .now() + remaining, execute: task)
      return
    }
    guard let song = queue.currentItem else { finish(id, skipped: true); return }
    queue.actionAtItemEnd = .pause
    endObserver = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime,
        object: song, queue: .main) { [weak self] _ in self?.finish(id) }
    itemObservation = queue.observe(\.currentItem, options: [.new]) { [weak self, weak song] player, _ in
      if player.currentItem !== song {
        DispatchQueue.main.async { self?.finish(id, skipped: true) }
      }
    }
  }

  public func definition() -> ModuleDefinition {
    Name("RewindSleep")
    Events("expired")
    Function("arm") { (playlist: SharedRef<AVQueuePlayer>, until: Double, id: Int) in
      DispatchQueue.main.async { self.arm(playlist.ref, until, id) }
    }
    Function("cancel") { (id: Int) in
      DispatchQueue.main.async { if self.token == id { self.clear() } }
    }
    OnDestroy { DispatchQueue.main.async { self.clear() } }
  }
}
