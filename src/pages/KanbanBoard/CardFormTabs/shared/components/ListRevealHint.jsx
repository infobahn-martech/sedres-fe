import { Fragment } from "react";
import PropTypes from "prop-types";
import { FiMessageSquare } from "react-icons/fi";
import "./ListRevealHint.scss";

const SHOW_KEYS = ["Space", "E", "A"];
const HIDE_KEYS = ["Esc"];

/**
 * Keyboard hint for the hidden feed listing: "Press Space + E + A to view …" while
 * hidden, "Press Esc to hide …" while shown. Positioned absolutely at the top-right
 * of the nearest positioned ancestor (the editor's mention host), over the toolbar.
 */
function ListRevealHint({ label, isListVisible }) {
    const keys = isListVisible ? HIDE_KEYS : SHOW_KEYS;

    return (
        <div className="list-reveal-hint" aria-hidden="true">
            <FiMessageSquare size={12} className="list-reveal-hint-icon" />
            <span>Press</span>
            <span className="list-reveal-hint-keys">
                {keys.map((key, index) => (
                    <Fragment key={key}>
                        {index > 0 && <span className="list-reveal-hint-plus">+</span>}
                        <kbd>{key}</kbd>
                    </Fragment>
                ))}
            </span>
            <span>
                {isListVisible ? "to hide" : "to view"} {label}
            </span>
        </div>
    );
}

ListRevealHint.propTypes = {
    label: PropTypes.string.isRequired,
    isListVisible: PropTypes.bool,
};

export default ListRevealHint;
