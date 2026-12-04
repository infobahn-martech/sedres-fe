import { create } from 'zustand';
import useAlertReducer from './AlertReducer';
import landingNoteService from '../services/landingNoteService';

const useLandingNoteReducer = create((set) => ({
    isLoadingList: false,
    isLoadingSave: false,
    isLoadingUpdate: false,
    isLoadingDelete: false,
    isLoadingConvert: false,
    landingNotes: [],
    landingTotal: 0,
    landingNotesCount: 0,

    getLandingNotesTotal: async ({ call_id }) => {
        try {
            const { data } = await landingNoteService.getLandingNotesTotal(call_id);
            set({ landingNotesCount: data?.total ?? 0 });
        } catch {
            set({ landingNotesCount: 0 });
        }
    },

    getAllLandingNotes: async ({ call_id, ...params }) => {
        try {
            set({ isLoadingList: true });
            const { data } = await landingNoteService.getAllLandingNotes(call_id, params);
            const notes = data?.data ?? [];
            set({ landingNotes: notes, landingTotal: data?.pagination?.total ?? notes.length, isLoadingList: false });
        } catch (err) {
            const { error } = useAlertReducer.getState();
            set({ isLoadingList: false, landingNotes: [], landingTotal: 0 });
            error(err?.response?.data?.message ?? err.message);
        }
    },

    getLandingNoteById: async ({ id, cb }) => {
        try {
            const { data } = await landingNoteService.getLandingNoteById(id);
            cb?.(data?.data ?? null);
        } catch (err) {
            const { error } = useAlertReducer.getState();
            error(err?.response?.data?.message ?? err.message);
            cb?.(null);
        }
    },

    saveLandingNote: async ({ data, cb }) => {
        try {
            set({ isLoadingSave: true });
            const { data: resData } = await landingNoteService.saveLandingNote(data);
            set({ isLoadingSave: false });
            const { success } = useAlertReducer.getState();
            success(resData?.message ?? 'Landing note saved successfully');
            cb?.();
        } catch (err) {
            const { error } = useAlertReducer.getState();
            set({ isLoadingSave: false });
            error(err?.response?.data?.message ?? err.message);
        }
    },

    updateLandingNote: async ({ landingNoteId, data, cb }) => {
        try {
            set({ isLoadingUpdate: true });
            const { data: resData } = await landingNoteService.updateLandingNote(landingNoteId, data);
            set({ isLoadingUpdate: false });
            const { success } = useAlertReducer.getState();
            success(resData?.message ?? 'Landing note updated successfully');
            cb?.();
        } catch (err) {
            const { error } = useAlertReducer.getState();
            set({ isLoadingUpdate: false });
            error(err?.response?.data?.message ?? err.message);
        }
    },

    deleteLandingNote: async ({ landingNoteId, cb }) => {
        try {
            set({ isLoadingDelete: true });
            const { data } = await landingNoteService.deleteLandingNote(landingNoteId);
            set({ isLoadingDelete: false });
            const { success } = useAlertReducer.getState();
            success(data?.message ?? 'Landing note deleted successfully');
            cb?.();
        } catch (err) {
            const { error } = useAlertReducer.getState();
            set({ isLoadingDelete: false });
            error(err?.response?.data?.message ?? err.message);
        }
    },

    convertLandingNote: async ({ data, cb }) => {
        try {
            set({ isLoadingConvert: true });
            const { data: resData } = await landingNoteService.convertLandingNoteToDispatch(data);
            set({ isLoadingConvert: false });
            const { success } = useAlertReducer.getState();
            success(resData?.message ?? 'Landing note converted to dispatch note successfully');
            cb?.(resData);
        } catch (err) {
            const { error } = useAlertReducer.getState();
            set({ isLoadingConvert: false });
            error(err?.response?.data?.message ?? err.message);
        }
    },
}));

export default useLandingNoteReducer;
