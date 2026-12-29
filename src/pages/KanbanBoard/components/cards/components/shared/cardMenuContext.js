import { createContext } from "react";

/** Provided by the board page as { boardId, onChanged }; without it the card shows no menu. */
export const CardMenuContext = createContext(null);
