import ExpoModulesCore
import UIKit
import UniformTypeIdentifiers

private final class FolderPicker: NSObject, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
  var request: Promise?

  func finish(_ url: URL?) {
    guard let promise = request else { return }
    request = nil
    guard let url else { promise.resolve(nil); return }
    guard url.startAccessingSecurityScopedResource() else {
      promise.reject("ERR_ACCESS", "No folder grant")
      return
    }
    defer { url.stopAccessingSecurityScopedResource() }
    do {
      let data = try url.bookmarkData(options: .minimalBookmark, includingResourceValuesForKeys: nil, relativeTo: nil)
      promise.resolve(["uri": url.absoluteString, "name": url.lastPathComponent, "bookmark": data.base64EncodedString()])
    } catch { promise.reject("ERR_BOOKMARK", "Cannot retain access to this folder") }
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    finish(urls.first)
  }
  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish(nil) }
  func presentationControllerDidDismiss(_ controller: UIPresentationController) { finish(nil) }
}

public final class RewindFolderModule: Module {
  private let picker = FolderPicker()

  // Resolve the bookmark for each read so a cancelled scan never leaks a scope.
  private func read<T>(_ token: String, _ path: String?, _ body: (URL) throws -> T) throws -> T {
    guard let data = Data(base64Encoded: token) else { throw CocoaError(.fileReadCorruptFile) }
    var stale = false
    let root = try URL(resolvingBookmarkData: data, bookmarkDataIsStale: &stale)
    guard !stale, root.startAccessingSecurityScopedResource() else { throw CocoaError(.fileReadNoPermission) }
    defer { root.stopAccessingSecurityScopedResource() }
    guard let url = path.map({ URL(string: $0) }) ?? root else { throw CocoaError(.fileReadCorruptFile) }
    let base = root.resolvingSymlinksInPath().standardizedFileURL.pathComponents
    guard url.isFileURL, url.resolvingSymlinksInPath().standardizedFileURL.pathComponents.starts(with: base) else {
      throw CocoaError(.fileReadNoPermission)
    }
    let status = try url.resourceValues(forKeys: [.ubiquitousItemDownloadingStatusKey])
    if status.ubiquitousItemDownloadingStatus == .notDownloaded { throw CocoaError(.fileReadNoSuchFile) }
    var error: NSError?
    var result: Result<T, Error>?
    NSFileCoordinator().coordinate(readingItemAt: url, options: .withoutChanges, error: &error) { item in
      result = Result { try body(item) }
    }
    if let error { throw error }
    guard let result else { throw CocoaError(.fileReadUnknown) }
    return try result.get()
  }

  public func definition() -> ModuleDefinition {
    Name("RewindFolder")
    AsyncFunction("pick") { (promise: Promise) in
      guard self.picker.request == nil, let presenter = self.appContext?.utilities?.currentViewController() else {
        promise.reject("ERR_PICKER", "No available window")
        return
      }
      let controller = UIDocumentPickerViewController(forOpeningContentTypes: [.folder], asCopy: false)
      self.picker.request = promise
      controller.delegate = self.picker
      controller.presentationController?.delegate = self.picker
      presenter.present(controller, animated: true)
    }.runOnQueue(.main)

    AsyncFunction("list") { (bookmark: String, directory: String?) -> [[String: Any]] in
      try self.read(bookmark, directory) { url in
        let keys: Set<URLResourceKey> = [.isDirectoryKey, .isSymbolicLinkKey, .fileSizeKey, .contentModificationDateKey]
        let items = try FileManager.default.contentsOfDirectory(at: url, includingPropertiesForKeys: Array(keys))
        guard items.count <= 50000 else { throw CocoaError(.fileReadTooLarge) }
        return try items.compactMap { item -> [String: Any]? in
          let values = try item.resourceValues(forKeys: keys)
          if values.isSymbolicLink == true { return nil }
          guard let directory = values.isDirectory else { throw CocoaError(.fileReadUnknown) }
          return ["uri": item.absoluteString, "name": item.lastPathComponent, "directory": directory,
                  "size": values.fileSize ?? -1, "modified": (values.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000]
        }
      }
    }

    AsyncFunction("stage") { (bookmark: String, path: String) -> String in
      try self.read(bookmark, path) { url in
        let target = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask,
          appropriateFor: nil, create: false).appendingPathComponent("rewind-v1/pending.copy")
        try FileManager.default.copyItem(at: url, to: target)
        return target.absoluteString
      }
    }
  }
}
