import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import ReactQuill from "react-quill";
import DOMPurify from "dompurify";
import { FiEdit2, FiTrash2, FiMessageSquare } from "react-icons/fi";
import "react-quill/dist/quill.snow.css";
import "@/design/scss/invoice.scss";
import "@/design/scss/comments.scss";
import kanbanBoardService from "@/services/kanbanBoardService";
import { unwrapListResponse } from "@/shared/helpers/callFileFormOptions";
import { notify } from "@/components/Toaster";
import DeleteConfirmationModal from "@/components/DeleteConfirmationModal";

const QUILL_MODULES = {
  toolbar: [
    [{ header: [1, 2, 3, false] }],
    ["bold", "italic", "underline", "strike"],
    [{ color: [] }, { background: [] }],
    [{ align: [] }],
    [{ list: "ordered" }, { list: "bullet" }],
    ["blockquote", "link"],
    ["clean"],
  ],
};

const QUILL_FORMATS = [
  "header",
  "bold",
  "italic",
  "underline",
  "strike",
  "color",
  "background",
  "align",
  "list",
  "bullet",
  "blockquote",
  "link",
];

const isEmptyHtml = (html) =>
  !html || html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim().length === 0;

const getErrorMessage = (error, fallback) => {
  const msg = error?.response?.data?.message || error?.response?.data?.error || error?.message;
  return typeof msg === "string" && msg ? msg : fallback;
};

const mapComment = (row) => ({
  id: row.comment_id,
  userName: row.user_name ?? "",
  content: row.comment_text ?? "",
  createdDate: row.created_date ?? "",
});

/**
 * Comments tab of a GRO / Custom Clearance task card: one large rich-text composer with the
 * card's comment history beside it, under the same brand band as the other task tabs.
 * Backed by the kanban card comments API (get / add / update / delete_card_comment).
 */
export default function GroTaskCommentsPanel({ navigation = null, cardId }) {
  const [comments, setComments] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [text, setText] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadComments = useCallback(async () => {
    if (!cardId) return;
    setIsLoading(true);
    setLoadError(false);
    try {
      const { data } = await kanbanBoardService.getCardComments(cardId);
      setComments(unwrapListResponse(data).map(mapComment));
    } catch {
      setComments([]);
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [cardId]);

  useEffect(() => {
    loadComments();
  }, [loadComments]);

  const resetComposer = useCallback(() => {
    setEditingId(null);
    setText("");
  }, []);

  const handleSave = useCallback(async () => {
    if (!cardId || isSaving || isEmptyHtml(text)) return;
    const isEditing = editingId != null;
    const formData = new FormData();
    if (isEditing) formData.append("comment_id", String(editingId));
    else formData.append("card_id", String(cardId));
    formData.append("comment_text", text);
    formData.append("mentions", JSON.stringify([]));
    formData.append("send_email", "0");

    setIsSaving(true);
    try {
      const { data } = isEditing
        ? await kanbanBoardService.updateCardComment(formData)
        : await kanbanBoardService.addCardComment(formData);
      notify(data?.message || (isEditing ? "Comment updated successfully." : "Comment added successfully."), "success");
      resetComposer();
      await loadComments();
    } catch (error) {
      notify(getErrorMessage(error, isEditing ? "Failed to update comment." : "Failed to add comment."), "error");
    } finally {
      setIsSaving(false);
    }
  }, [cardId, isSaving, text, editingId, resetComposer, loadComments]);

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await kanbanBoardService.deleteCardComment(deleteTarget.id);
      notify("Comment deleted successfully.", "success");
      if (deleteTarget.id === editingId) resetComposer();
      setDeleteTarget(null);
      await loadComments();
    } catch (error) {
      notify(getErrorMessage(error, "Failed to delete comment."), "error");
    } finally {
      setIsDeleting(false);
    }
  }, [deleteTarget, isDeleting, editingId, resetComposer, loadComments]);

  const busy = isSaving || isDeleting;

  return (
    <div className="gro-crew-immigration-panel gro-crew-imm-panel gro-crew-imm-panel--comments">
      <div className="gro-crew-immigration-toolbar gro-crew-imm-toolbar">
        <div className="gro-crew-imm-toolbar-group">{navigation}</div>
      </div>

      <div className="gro-comments">
        <section className="gro-comments-editor" aria-label={editingId != null ? "Edit comment" : "Write a comment"}>
          <div className="react-quill-wrapper gro-comments-quill">
            <ReactQuill
              theme="snow"
              value={text}
              onChange={setText}
              modules={QUILL_MODULES}
              formats={QUILL_FORMATS}
              readOnly={isSaving}
              placeholder="Write a comment…"
            />
          </div>
          <div className="gro-comments-actions">
            {editingId != null ? (
              <button type="button" className="comments-tab-cancel-btn" onClick={resetComposer} disabled={isSaving}>
                Cancel
              </button>
            ) : null}
            <button
              type="button"
              className="comments-tab-save-btn"
              onClick={handleSave}
              disabled={!cardId || isSaving || isEmptyHtml(text)}
            >
              {editingId != null ? (isSaving ? "Updating…" : "Update") : isSaving ? "Adding…" : "Add Comment"}
            </button>
          </div>
        </section>

        <aside className="gro-comments-history" aria-label="Comments">
          <div className="gro-comments-history-title">
            <FiMessageSquare aria-hidden />
            Comments
            {!isLoading ? <span className="gro-comments-count">{comments.length}</span> : null}
          </div>
          <div className="gro-comments-history-scroll">
            {isLoading ? (
              <div className="gro-docs-lib-message" role="status">
                <span className="gro-skel-spinner" aria-hidden="true" />
                Loading comments…
              </div>
            ) : loadError ? (
              <div className="gro-docs-lib-message">
                Couldn’t load comments.{" "}
                <button type="button" className="gro-comments-retry" onClick={loadComments}>
                  Retry
                </button>
              </div>
            ) : comments.length === 0 ? (
              <div className="gro-docs-lib-message">No comments yet.</div>
            ) : (
              <ul className="gro-comments-list">
                {comments.map((comment) => (
                  <li
                    key={comment.id}
                    className={`gro-comments-item${comment.id === editingId ? " is-editing" : ""}`}
                  >
                    <div className="gro-comments-item-head">
                      <span className="gro-comments-avatar" aria-hidden>
                        {(comment.userName || "?").trim().charAt(0).toUpperCase() || "?"}
                      </span>
                      <span className="gro-comments-item-meta">
                        <span className="gro-comments-author">{comment.userName || "Unknown user"}</span>
                        {comment.createdDate ? <span className="gro-comments-date">{comment.createdDate}</span> : null}
                      </span>
                      <span className="gro-comments-item-actions comments-tab-comment-actions">
                        <button
                          type="button"
                          className="subtasks-tab-edit-btn"
                          aria-label="Edit comment"
                          disabled={busy}
                          onClick={() => {
                            setEditingId(comment.id);
                            setText(comment.content);
                          }}
                        >
                          <FiEdit2 size={14} />
                        </button>
                        <button
                          type="button"
                          className="subtasks-tab-edit-btn comments-tab-delete-btn"
                          aria-label="Delete comment"
                          disabled={busy}
                          onClick={() => setDeleteTarget(comment)}
                        >
                          <FiTrash2 size={14} />
                        </button>
                      </span>
                    </div>
                    <div
                      className="gro-comments-body ql-editor"
                      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(comment.content) }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      <DeleteConfirmationModal
        show={deleteTarget != null}
        onCancel={() => !isDeleting && setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        isLoading={isDeleting}
        deleteText="Are you sure you want to delete this comment?"
      />
    </div>
  );
}

GroTaskCommentsPanel.propTypes = {
  navigation: PropTypes.node,
  cardId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
};
