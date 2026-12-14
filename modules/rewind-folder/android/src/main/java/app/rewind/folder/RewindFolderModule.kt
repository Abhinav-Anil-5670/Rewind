package app.rewind.folder

import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Expo's tree picker takes the persisted grant. Query the cursor directly so
// a failed or still-loading provider is distinguishable from an empty directory.
class RewindFolderModule : Module() {
  private val resolver get() = requireNotNull(appContext.reactContext).contentResolver

  override fun definition() = ModuleDefinition {
    Name("RewindFolder")

    AsyncFunction("release") { root: String ->
      val uri = Uri.parse(root)
      resolver.persistedUriPermissions.firstOrNull { it.uri == uri }?.let { grant ->
        var flags = Intent.FLAG_GRANT_READ_URI_PERMISSION
        if (grant.isWritePermission) flags = flags or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        resolver.releasePersistableUriPermission(uri, flags)
      }
      Unit
    }

    AsyncFunction("list") { root: String, path: String ->
      val tree = Uri.parse(root)
      check(resolver.persistedUriPermissions.any { it.uri == tree && it.isReadPermission })
      val parent = if (path == root) DocumentsContract.getTreeDocumentId(tree)
        else DocumentsContract.getDocumentId(Uri.parse(path))
      // Some providers give an empty child cursor for a missing parent.
      val document = DocumentsContract.buildDocumentUriUsingTree(tree, parent)
      requireNotNull(resolver.query(document, arrayOf(Document.COLUMN_MIME_TYPE), null, null, null)).use { cursor ->
        check(cursor.moveToFirst() && cursor.getString(0) == Document.MIME_TYPE_DIR)
        check(!cursor.extras.getBoolean(DocumentsContract.EXTRA_LOADING))
        check(!cursor.extras.containsKey(DocumentsContract.EXTRA_ERROR))
      }
      val uri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parent)
      val fields = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME,
        Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED)
      val records = mutableListOf<Map<String, Any?>>()
      requireNotNull(resolver.query(uri, fields, null, null, null)).use { cursor ->
        check(!cursor.extras.getBoolean(DocumentsContract.EXTRA_LOADING))
        check(!cursor.extras.containsKey(DocumentsContract.EXTRA_ERROR))
        while (cursor.moveToNext()) {
          check(records.size < 50000)
          val child = DocumentsContract.buildDocumentUriUsingTree(tree, requireNotNull(cursor.getString(0)))
          records.add(mapOf(
            "uri" to child.toString(),
            "name" to requireNotNull(cursor.getString(1)),
            "directory" to (requireNotNull(cursor.getString(2)) == Document.MIME_TYPE_DIR),
            "size" to if (cursor.isNull(3)) null else cursor.getLong(3),
            "modified" to if (cursor.isNull(4)) null else cursor.getLong(4)
          ))
        }
        check(records.size == cursor.count)
      }
      records
    }
  }
}
