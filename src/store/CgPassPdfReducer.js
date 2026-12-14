import { create } from "zustand";
import useAlertReducer from "./AlertReducer";
import cgPassPdfService from "../services/cgPassPdfService";

const useCgPassPdfReducer = create((set) => ({
  isGenerating: false,

  generateCgPassPdf: async ({ payload, cb }) => {
    const { success, error } = useAlertReducer.getState();
    set({ isGenerating: true });
    try {
      const res = await cgPassPdfService.generate(payload);
      const body = res?.data ?? {};
      const result = body.data && typeof body.data === "object" ? body.data : body;
      if (String(body.status ?? result.status ?? "success").toLowerCase() !== "success" && body.status !== true) {
        error(body.message || "Failed to generate the CG Pass PDF.");
        return;
      }
      if (result.file_url) window.open(result.file_url, "_blank", "noopener,noreferrer");
      success(body.message || "CG Pass PDF generated.");
      cb?.();
    } catch (err) {
      error(err?.response?.data?.message ?? err?.message);
    } finally {
      set({ isGenerating: false });
    }
  },
}));

export default useCgPassPdfReducer;
