/**
 * Shared helpers for card comment composers (call-file Comments tab and the
 * GRO task-card Comments panel): @mentions, attachment validation and display mapping.
 */
export const MENTION_TRIGGER_REGEX = /@([^\s@]*)$/;

export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10MB
export const ALLOWED_ATTACHMENT_EXTENSIONS = [".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp"];

export const getFileExtension = (file) => `.${(file.name.split(".").pop() || "").toLowerCase()}`;

export const validateAttachmentFiles = (fileList) => {
    const files = Array.from(fileList || []);
    const valid = [];
    const errors = [];

    files.forEach((file) => {
        if (!ALLOWED_ATTACHMENT_EXTENSIONS.includes(getFileExtension(file))) {
            errors.push(`${file.name}: unsupported file type.`);
            return;
        }
        if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
            errors.push(`${file.name}: exceeds 10MB size limit.`);
            return;
        }
        valid.push(file);
    });

    return { valid, errors };
};

export const stripHtmlContent = (html) => {
    if (!html) return "";
    return html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
};

export const isEmptyHtmlContent = (html) => stripHtmlContent(html).length === 0;

export const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Comments store mentions as plain "@Name" text, not a distinct Quill blot, so
// highlighting them means matching against known user names after sanitizing —
// makes it visually obvious who a comment is replying to/mentioning.
export const highlightMentions = (safeHtml, mentionableNames) => {
    if (!safeHtml || mentionableNames.length === 0) return safeHtml;

    const sortedNames = [...mentionableNames].sort((a, b) => b.length - a.length);
    const pattern = new RegExp(`@(${sortedNames.map(escapeRegExp).join("|")})`, "g");

    return safeHtml.replace(pattern, '<span class="comments-tab-mention-highlight">@$1</span>');
};

export const getInitial = (name) => (name || "?").trim().charAt(0).toUpperCase() || "?";

export const mapCommentFromResponse = (row) => ({
    id: row.comment_id,
    userId: row.user_id ?? null,
    userName: row.user_name ?? "",
    content: row.comment_text,
    mentions: row.mentions ?? [],
    attachment: row.attachment
        ? { name: row.attachment, url: row.attachment_url ?? null }
        : null,
    created_date: row.created_date ?? null,
});

// Backend stores one attachment per comment row, so a multi-file send creates
// several consecutive rows (same author/text). Group those back into a single
// display card so the UI reads as one message with multiple files attached.
export const groupCommentsForDisplay = (commentsList) => {
    const groups = [];

    commentsList.forEach((comment) => {
        const last = groups[groups.length - 1];
        const belongsToLastGroup =
            last &&
            last.userName === (comment.userName || "") &&
            last.content === comment.content;

        if (belongsToLastGroup) {
            if (comment.attachment) last.attachments.push(comment.attachment);
            last.commentIds.push(comment.id);
        } else {
            groups.push({
                id: comment.id,
                userId: comment.userId,
                userName: comment.userName,
                content: comment.content,
                mentions: comment.mentions,
                created_date: comment.created_date,
                attachments: comment.attachment ? [comment.attachment] : [],
                commentIds: [comment.id],
            });
        }
    });

    return groups;
};

export const mapManagersFromResponse = (rows) =>
    (rows || []).map((row) => ({
        user_id: row.user_id,
        user_name: row.name ?? "",
        avatar: row.avatar ?? null,
        email: row.email ?? "",
    }));

export const getMentionContext = (editor) => {
    const selection = editor.getSelection();
    if (!selection) return null;

    const textBefore = editor.getText(0, selection.index);
    const match = textBefore.match(MENTION_TRIGGER_REGEX);
    if (!match) return null;

    return {
        search: match[1] || "",
        startIndex: selection.index - match[0].length,
        matchLength: match[0].length,
    };
};
