import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import ReactQuill from "react-quill";
import DOMPurify from "dompurify";
import { FiEdit2, FiTrash2, FiMessageSquare, FiFile, FiPaperclip, FiUploadCloud } from "react-icons/fi";
import "react-quill/dist/quill.snow.css";
import "@/design/scss/invoice.scss";
import "@/design/scss/comments.scss";
import kanbanBoardService from "@/services/kanbanBoardService";
import userService from "@/services/userService";
import { unwrapListResponse } from "@/shared/helpers/callFileFormOptions";
import { notify } from "@/components/Toaster";
import DeleteConfirmationModal from "@/components/DeleteConfirmationModal";
import useAuthReducer from "@/store/AuthReducer";
import {
  ALLOWED_ATTACHMENT_EXTENSIONS,
  getInitial,
  getMentionContext,
  groupCommentsForDisplay,
  highlightMentions,
  isEmptyHtmlContent,
  mapCommentFromResponse,
  mapManagersFromResponse,
  validateAttachmentFiles,
} from "@/pages/KanbanBoard/CardFormTabs/Import/tabs/comments/commentUtils";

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

const getErrorMessage = (error, fallback) => {
  const msg = error?.response?.data?.message || error?.response?.data?.error || error?.message;
  return typeof msg === "string" && msg ? msg : fallback;
};

/**
 * Comments tab of a GRO / Custom Clearance task card: one large rich-text composer with the
 * card's comment history beside it, under the same brand band as the other task tabs.
 * Supports @mentions and file attachments (same contract as the call-file Comments tab).
 * Backed by the kanban card comments API (get / add / update / delete_card_comment).
 */
export default function GroTaskCommentsPanel({ navigation = null, cardId }) {
  const quillRef = useRef(null);
  const fileInputRef = useRef(null);
  const [comments, setComments] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [text, setText] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [users, setUsers] = useState([]);
  const [isUsersLoading, setIsUsersLoading] = useState(false);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionSearch, setMentionSearch] = useState("");
  const [mentionUserIds, setMentionUserIds] = useState([]);
  const [attachmentFiles, setAttachmentFiles] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [sendAsEmail, setSendAsEmail] = useState(false);
  const [emailFrom, setEmailFrom] = useState("");
  // null = not typed by the user, so "To" follows the mentions
  const [emailToDraft, setEmailToDraft] = useState(null);

  const profileEmail = useAuthReducer((state) => state.profileData?.email);

  const loadComments = useCallback(async () => {
    if (!cardId) return;
    setIsLoading(true);
    setLoadError(false);
    try {
      const { data } = await kanbanBoardService.getCardComments(cardId);
      setComments(unwrapListResponse(data).map(mapCommentFromResponse));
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

  useEffect(() => {
    let cancelled = false;
    const loadUsers = async () => {
      setIsUsersLoading(true);
      try {
        const { data } = await userService.getAllUsers();
        if (!cancelled) setUsers(mapManagersFromResponse(unwrapListResponse(data)));
      } catch {
        if (!cancelled) setUsers([]);
      } finally {
        if (!cancelled) setIsUsersLoading(false);
      }
    };
    loadUsers();
    return () => {
      cancelled = true;
    };
  }, []);

  // One backend row per attachment — regroup consecutive rows into one display item.
  const groupedComments = useMemo(() => groupCommentsForDisplay(comments), [comments]);

  const mentionableNames = useMemo(() => users.map((user) => user.user_name).filter(Boolean), [users]);

  const mentionedEmails = useMemo(
    () =>
      users
        .filter((user) => mentionUserIds.some((id) => String(id) === String(user.user_id)))
        .map((user) => user.email)
        .filter(Boolean),
    [users, mentionUserIds]
  );
  const emailTo = emailToDraft ?? mentionedEmails.join(", ");

  // Prefill the email header the same way the call-file Comments tab does.
  useEffect(() => {
    if (profileEmail && !emailFrom) setEmailFrom(profileEmail);
  }, [profileEmail, emailFrom]);

  const filteredUsers = useMemo(() => {
    const term = mentionSearch.trim().toLowerCase();
    if (!term) return users;
    return users.filter((user) => (user.user_name || "").toLowerCase().includes(term));
  }, [users, mentionSearch]);

  const closeMentionDropdown = useCallback(() => {
    setMentionOpen(false);
    setMentionSearch("");
  }, []);

  const handleTextChange = useCallback(
    (html, _delta, _source, editor) => {
      setText(html);
      const context = getMentionContext(editor);
      if (context) {
        setMentionOpen(true);
        setMentionSearch(context.search);
      } else {
        closeMentionDropdown();
      }
    },
    [closeMentionDropdown]
  );

  const handleSelectUser = useCallback(
    (user) => {
      const editor = quillRef.current?.getEditor?.();
      if (!editor) return;
      const context = getMentionContext(editor);
      if (!context) return;

      const mentionText = `@${user.user_name} `;
      editor.deleteText(context.startIndex, context.matchLength, "user");
      editor.insertText(context.startIndex, mentionText, "user");
      editor.setSelection(context.startIndex + mentionText.length, 0, "user");

      setText(editor.root.innerHTML);
      setMentionUserIds((prev) =>
        prev.some((id) => String(id) === String(user.user_id)) ? prev : [...prev, user.user_id]
      );
      closeMentionDropdown();
    },
    [closeMentionDropdown]
  );

  const handleAttachFiles = useCallback((fileList) => {
    const { valid, errors } = validateAttachmentFiles(fileList);
    if (errors.length > 0) notify(errors.join(" "), "error");
    if (valid.length === 0) return;
    setAttachmentFiles((prev) => {
      const existingKeys = new Set(prev.map((file) => `${file.name}_${file.size}`));
      return [...prev, ...valid.filter((file) => !existingKeys.has(`${file.name}_${file.size}`))];
    });
  }, []);

  const resetComposer = useCallback(() => {
    setEditingId(null);
    setText("");
    setMentionUserIds([]);
    setAttachmentFiles([]);
    setEmailToDraft(null);
    closeMentionDropdown();
  }, [closeMentionDropdown]);

  const buildFormData = useCallback(
    (attachment) => {
      const formData = new FormData();
      if (editingId != null) formData.append("comment_id", String(editingId));
      else formData.append("card_id", String(cardId));
      formData.append("comment_text", text);
      formData.append("mentions", JSON.stringify(mentionUserIds));
      formData.append("send_email", sendAsEmail ? "1" : "0");
      if (editingId == null && sendAsEmail) formData.append("to_email", emailTo.trim());
      if (attachment) formData.append("attachment", attachment);
      return formData;
    },
    [cardId, editingId, text, mentionUserIds, sendAsEmail, emailTo]
  );

  const handleSave = useCallback(async () => {
    if (!cardId || isSaving || isEmptyHtmlContent(text)) return;
    const isEditing = editingId != null;

    setIsSaving(true);
    try {
      if (isEditing) {
        // A comment row holds one attachment, so an edit keeps only the first selected file.
        const { data } = await kanbanBoardService.updateCardComment(buildFormData(attachmentFiles[0] ?? null));
        notify(data?.message || "Comment updated successfully.", "success");
      } else if (attachmentFiles.length > 1) {
        // No multi-attachment support on the backend: one comment row per file.
        const results = await Promise.allSettled(
          attachmentFiles.map((file) => kanbanBoardService.addCardComment(buildFormData(file)))
        );
        const failed = results.filter((result) => result.status === "rejected").length;
        notify(
          failed > 0
            ? `${failed} of ${attachmentFiles.length} comments failed to add.`
            : `${attachmentFiles.length} comments added successfully.`,
          failed > 0 ? "error" : "success"
        );
      } else {
        const { data } = await kanbanBoardService.addCardComment(buildFormData(attachmentFiles[0] ?? null));
        notify(data?.message || "Comment added successfully.", "success");
      }
      resetComposer();
      await loadComments();
    } catch (error) {
      notify(getErrorMessage(error, isEditing ? "Failed to update comment." : "Failed to add comment."), "error");
    } finally {
      setIsSaving(false);
    }
  }, [cardId, isSaving, text, editingId, attachmentFiles, buildFormData, resetComposer, loadComments]);

  const handleEditOpen = useCallback(
    (group) => {
      setEditingId(group.id);
      setText(group.content);
      setMentionUserIds((group.mentions || []).map((mention) => mention.user_id));
      setAttachmentFiles([]);
      closeMentionDropdown();
    },
    [closeMentionDropdown]
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteTarget || isDeleting) return;
    const ids = deleteTarget.commentIds || [deleteTarget.id];
    setIsDeleting(true);
    try {
      const results = await Promise.allSettled(ids.map((id) => kanbanBoardService.deleteCardComment(id)));
      const failed = results.filter((result) => result.status === "rejected").length;
      notify(
        failed > 0 ? `${failed} of ${ids.length} items failed to delete.` : "Comment deleted successfully.",
        failed > 0 ? "error" : "success"
      );
      if (ids.includes(editingId)) resetComposer();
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
        <section
          className={`gro-comments-editor${isDragging ? " is-dragging" : ""}`}
          aria-label={editingId != null ? "Edit comment" : "Write a comment"}
          onDragEnter={(event) => {
            event.preventDefault();
            if (!isSaving) setIsDragging(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!isSaving) setIsDragging(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setIsDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            if (!isSaving) handleAttachFiles(event.dataTransfer.files);
          }}
        >
          {isDragging && (
            <div className="comments-tab-drop-overlay" aria-hidden="true">
              <FiUploadCloud size={22} />
              <span>Drop files to attach</span>
            </div>
          )}

          {sendAsEmail && (
            <div className="comments-tab-email-fields">
              <div className="comments-tab-email-field">
                <span className="comments-tab-email-label">From</span>
                <input
                  type="email"
                  className="comments-tab-email-value comments-tab-email-input"
                  value={emailFrom}
                  onChange={(event) => setEmailFrom(event.target.value)}
                  placeholder="You"
                  disabled={isSaving}
                />
              </div>
              <div className="comments-tab-email-field">
                <span className="comments-tab-email-label">To</span>
                <input
                  type="text"
                  className="comments-tab-email-value comments-tab-email-input"
                  value={emailTo}
                  onChange={(event) => setEmailToDraft(event.target.value)}
                  placeholder="Mention a user with @ to notify them"
                  disabled={isSaving}
                />
              </div>
            </div>
          )}

          <div className="gro-comments-mention-host">
            <div className="react-quill-wrapper gro-comments-quill">
              <ReactQuill
                ref={quillRef}
                theme="snow"
                value={text}
                onChange={handleTextChange}
                onBlur={closeMentionDropdown}
                modules={QUILL_MODULES}
                formats={QUILL_FORMATS}
                readOnly={isSaving}
                placeholder="Write a comment… (type @ to mention)"
              />
            </div>

            {mentionOpen && (
              <div className="comments-tab-mention-dropdown" role="listbox" aria-label="Mention a user">
                {isUsersLoading ? (
                  <p className="comments-tab-mention-status">Loading users...</p>
                ) : filteredUsers.length === 0 ? (
                  <p className="comments-tab-mention-status">No users found</p>
                ) : (
                  filteredUsers.map((user) => (
                    <button
                      key={user.user_id}
                      type="button"
                      className="comments-tab-mention-option"
                      role="option"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => handleSelectUser(user)}
                    >
                      <span className="comments-tab-mention-avatar">
                        {user.avatar ? (
                          <img src={user.avatar} alt="" />
                        ) : (
                          <span className="comments-tab-mention-avatar-fallback">{getInitial(user.user_name)}</span>
                        )}
                      </span>
                      <span className="comments-tab-mention-name">{user.user_name}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {attachmentFiles.length > 0 && (
            <div className="comments-tab-doc-chip-list">
              {attachmentFiles.map((file, index) => (
                <div className="comments-tab-doc-chip" key={`${file.name}_${file.size}`}>
                  <FiFile size={13} className="comments-tab-attachment-icon" />
                  <span className="comments-tab-doc-name" title={file.name}>
                    {file.name}
                  </span>
                  <button
                    type="button"
                    className="subtasks-tab-doc-remove"
                    onClick={() => setAttachmentFiles((prev) => prev.filter((_, i) => i !== index))}
                    aria-label={`Remove ${file.name}`}
                    disabled={isSaving}
                  >
                    &times;
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="comments-tab-action-row gro-comments-actions">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ALLOWED_ATTACHMENT_EXTENSIONS.join(",")}
              className="file-input-hidden"
              onChange={(event) => {
                handleAttachFiles(event.target.files);
                event.target.value = "";
              }}
              disabled={isSaving}
            />
            <button
              type="button"
              className="comments-tab-attach-link"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSaving}
              title="PDF, DOC, DOCX, JPG, PNG, GIF, WEBP, BMP · Max 10MB per file"
            >
              <FiPaperclip size={14} />
              Attach files
            </button>
            <span className="comments-tab-attach-hint">or drag &amp; drop · PDF, DOC, images · max 10MB</span>

            <div className="comments-tab-action-right">
              <label className="comments-tab-send-email-toggle">
                <input
                  type="checkbox"
                  className="comments-tab-send-email-checkbox"
                  checked={sendAsEmail}
                  onChange={(event) => setSendAsEmail(event.target.checked)}
                  disabled={isSaving}
                />
                <span className="comments-tab-send-email-track">
                  <span className="comments-tab-send-email-thumb" />
                </span>
                <span className="comments-tab-send-email-text">Send as email</span>
              </label>
              {editingId != null ? (
                <button type="button" className="comments-tab-cancel-btn" onClick={resetComposer} disabled={isSaving}>
                  Cancel
                </button>
              ) : null}
              <button
                type="button"
                className="comments-tab-save-btn"
                onClick={handleSave}
                disabled={!cardId || isSaving || isEmptyHtmlContent(text)}
              >
                {editingId != null ? (isSaving ? "Updating…" : "Update") : isSaving ? "Adding…" : "Add Comment"}
              </button>
            </div>
          </div>
        </section>

        <aside className="gro-comments-history" aria-label="Comments">
          <div className="gro-comments-history-title">
            <FiMessageSquare aria-hidden />
            Comments
            {!isLoading ? <span className="gro-comments-count">{groupedComments.length}</span> : null}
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
            ) : groupedComments.length === 0 ? (
              <div className="gro-docs-lib-message">No comments yet.</div>
            ) : (
              <ul className="gro-comments-list">
                {groupedComments.map((group) => (
                  <li
                    key={group.id}
                    className={`gro-comments-item${group.commentIds.includes(editingId) ? " is-editing" : ""}`}
                  >
                    <div className="gro-comments-item-head">
                      <span className="gro-comments-avatar" aria-hidden>
                        {getInitial(group.userName)}
                      </span>
                      <span className="gro-comments-item-meta">
                        <span className="gro-comments-author">{group.userName || "Unknown user"}</span>
                        {group.created_date ? <span className="gro-comments-date">{group.created_date}</span> : null}
                      </span>
                      <span className="gro-comments-item-actions comments-tab-comment-actions">
                        {group.commentIds.length === 1 && (
                          <button
                            type="button"
                            className="subtasks-tab-edit-btn"
                            aria-label="Edit comment"
                            disabled={busy}
                            onClick={() => handleEditOpen(group)}
                          >
                            <FiEdit2 size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="subtasks-tab-edit-btn comments-tab-delete-btn"
                          aria-label="Delete comment"
                          disabled={busy}
                          onClick={() => setDeleteTarget(group)}
                        >
                          <FiTrash2 size={14} />
                        </button>
                      </span>
                    </div>
                    <div
                      className="gro-comments-body ql-editor"
                      dangerouslySetInnerHTML={{
                        __html: highlightMentions(DOMPurify.sanitize(group.content), mentionableNames),
                      }}
                    />
                    {group.attachments.length > 0 && (
                      <div className="comments-tab-comment-attachments">
                        {group.attachments.map((attachment, index) =>
                          attachment.url ? (
                            <a
                              key={`${attachment.name}_${index}`}
                              className="subtasks-tab-task-doc comments-tab-attachment-row"
                              href={attachment.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={attachment.name}
                            >
                              <FiFile size={12} className="comments-tab-attachment-icon" />
                              {attachment.name}
                            </a>
                          ) : (
                            <span
                              key={`${attachment.name}_${index}`}
                              className="subtasks-tab-task-doc comments-tab-attachment-row"
                              title={attachment.name}
                            >
                              <FiFile size={12} className="comments-tab-attachment-icon" />
                              {attachment.name}
                            </span>
                          )
                        )}
                      </div>
                    )}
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
