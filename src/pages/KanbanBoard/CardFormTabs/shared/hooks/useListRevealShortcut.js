import { useCallback, useEffect, useState } from "react";

const REVEAL_KEY_CODES = ["Space", "KeyE", "KeyA"];

const isTypingTarget = (target) =>
    target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName);

/**
 * Feed listings (Comments, Notes) are hidden by default; holding Space + E + A
 * together toggles them, and Esc hides an open listing. The Space + E + A combo is
 * ignored while typing in an input/editor so normal text entry never triggers it.
 * Returns { isListVisible, hideList } — call hideList when an action (edit/reply)
 * needs the editor back.
 */
const useListRevealShortcut = () => {
    const [isListVisible, setIsListVisible] = useState(false);

    useEffect(() => {
        const pressedKeys = new Set();

        const handleKeyDown = (event) => {
            if (isTypingTarget(event.target)) return;
            pressedKeys.add(event.code);
            if (REVEAL_KEY_CODES.every((code) => pressedKeys.has(code))) {
                event.preventDefault();
                pressedKeys.clear();
                setIsListVisible((prev) => !prev);
            }
        };
        const handleKeyUp = (event) => pressedKeys.delete(event.code);
        const handleBlur = () => pressedKeys.clear();

        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("keyup", handleKeyUp);
        window.addEventListener("blur", handleBlur);
        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("keyup", handleKeyUp);
            window.removeEventListener("blur", handleBlur);
        };
    }, []);

    // While the listing is open, Esc hides it. Registered in the capture phase and
    // stopped there so the same keypress doesn't also close the surrounding modal.
    useEffect(() => {
        if (!isListVisible) return undefined;

        const handleEscape = (event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            setIsListVisible(false);
        };

        window.addEventListener("keydown", handleEscape, true);
        return () => window.removeEventListener("keydown", handleEscape, true);
    }, [isListVisible]);

    const hideList = useCallback(() => setIsListVisible(false), []);

    return { isListVisible, hideList };
};

export default useListRevealShortcut;
