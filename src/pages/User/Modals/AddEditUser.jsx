import { useForm, Controller } from "react-hook-form";
import { useState, useEffect, useMemo } from "react";
import PhoneInput from "react-phone-input-2";
import PremiumSelect from "../../../components/form/PremiumSelect";
import "react-phone-input-2/lib/bootstrap.css";
import CustomModal from "../../../components/CustomModal";
import "../../../design/scss/prospect-modal.scss";
import "../../../design/scss/modal-designs.scss";
import "../../../design/scss/form-designs.scss";
import userIcon from "../../../assets/images/DummyProPic.avif";
import edit from "../../../assets/images/edit.svg";
import useUserReducer from "../../../store/UserReducer";
import useRoleReducer from "../../../store/RoleReducer";
import useWorkFlowReducer from "../../../store/WorkFlowReducer";
import usePortReducer from "../../../store/PortReducer";
import Gateway from "../../../gateway/gateway";
import workSpaceService from "../../../services/workSpaceService";
import SignatureUpload from "../../../components/form/SignatureUpload";

// Turns a relative file path from the API into an absolute URL
const resolveFileUrl = (path) => {
  if (!path || typeof path !== "string") return null;
  const trimmed = path.trim();
  if (!trimmed) return null;
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;
  const root = (import.meta.env.VITE_API_ENDPOINT || "").replace(/\/?$/, "/");
  return `${root}${trimmed.replace(/^\//, "")}`;
};

// Accepts an array, a comma-separated string, or a single id and returns string ids
const toIdArray = (value) => {
  if (value == null || value === "") return [];
  const list = Array.isArray(value) ? value : String(value).split(",");
  return list.map((id) => String(id).trim()).filter(Boolean);
};

export function UserModal({ showModal, closeModal, onSuccess }) {
  const [profileImage, setProfileImage] = useState(null);
  const [profileImagePreview, setProfileImagePreview] = useState(
    showModal?.image || userIcon
  );
  const [signatureFile, setSignatureFile] = useState(null);
  const [signaturePreview, setSignaturePreview] = useState(null);
  const [removeSignature, setRemoveSignature] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
    control,
    reset,
    watch,
    setValue,
    getValues,
  } = useForm({
    defaultValues: {
      phone: "",
      name: "",
      username: "",
      email: "",
      roleid: "",
      port_id: "",
      board_ids: [],
      workflow_ids: [],
      swimlane_ids: [],
      address: "",
    },
  });

  const watchedUsername = watch("username");
  const watchedBoardIds = watch("board_ids");
  const boardIdsKey = (watchedBoardIds || []).join(",");
  const watchedWorkflowIds = watch("workflow_ids");
  const workflowIdsKey = (watchedWorkflowIds || []).join(",");

  const { createUser, updateUser, addEditLoader } = useUserReducer(
    (state) => state
  );
  const { fetchRoles, roles, isLoading: isLoadingRoles } = useRoleReducer(
    (state) => state
  );
  const [activeBoards, setActiveBoards] = useState([]);
  const {
    boardsWorkflows,
    isLoadingBoardsWorkflows,
    getWorkflowsByBoards,
    workflowsSwimlanes,
    isLoadingWorkflowsSwimlanes,
    getSwimlanesByWorkflows,
  } = useWorkFlowReducer((state) => state);
  const { ports, getPorts, isLoading: isLoadingPorts } = usePortReducer(
    (state) => state
  );

  // --- helpers ---
  const roleOptions = useMemo(() => {
    return (roles || []).map((r) => ({
      id: String(r?._id ?? r?.role_id ?? ""), // ✅ supports either _id or role_id
      name: r?.name || "",
    }));
  }, [roles]);

  const isRolesReady = !isLoadingRoles && roleOptions.length > 0;
  const roleSelectOptions = useMemo(
    () => roleOptions.map((role) => ({ value: role.id, label: role.name })),
    [roleOptions]
  );

  const portSelectOptions = useMemo(
    () =>
      (ports || []).map((p) => ({
        value: String(p.port_id ?? ""),
        label: String(p.port_name ?? p.port ?? p.port_id ?? ""),
      })),
    [ports]
  );

  const boardSelectOptions = useMemo(
    () =>
      (activeBoards || []).map((b) => ({
        value: String(b.board_id),
        label: b.board_name,
      })),
    [activeBoards]
  );

  // With several boards selected, suffix the board name so same-named workflows stay distinguishable
  const workflowSelectOptions = useMemo(() => {
    if (!boardIdsKey) return [];
    const multipleBoards = boardIdsKey.includes(",");
    return (boardsWorkflows || []).map((wf) => {
      const boardLabel = boardSelectOptions.find((b) => b.value === wf.board_id)?.label;
      return {
        value: String(wf.workflow_id),
        label: multipleBoards && boardLabel
          ? `${wf.workflow_name} (${boardLabel})`
          : wf.workflow_name,
      };
    });
  }, [boardIdsKey, boardsWorkflows, boardSelectOptions]);

  const isWorkflowsReady =
    !!boardIdsKey && !isLoadingBoardsWorkflows && workflowSelectOptions.length > 0;

  // With several workflows selected, suffix the workflow name so same-named swimlanes stay distinguishable
  const swimlaneSelectOptions = useMemo(() => {
    if (!workflowIdsKey) return [];
    const multipleWorkflows = workflowIdsKey.includes(",");
    return (workflowsSwimlanes || []).map((sl) => {
      const workflowLabel =
        sl.workflow_name ||
        boardsWorkflows.find((wf) => String(wf.workflow_id) === sl.workflow_id)?.workflow_name;
      return {
        value: String(sl.swimlane_id),
        label: multipleWorkflows && workflowLabel
          ? `${sl.swimlane_name} (${workflowLabel})`
          : sl.swimlane_name,
      };
    });
  }, [workflowIdsKey, workflowsSwimlanes, boardsWorkflows]);

  const isSwimlanesReady =
    !!workflowIdsKey && !isLoadingWorkflowsSwimlanes && swimlaneSelectOptions.length > 0;

  // Keeps only swimlanes that belong to the given workflows
  const pruneSwimlanes = (keptWorkflowIds) => {
    const keptSwimlaneIds = new Set(
      workflowsSwimlanes
        .filter((sl) => keptWorkflowIds.includes(sl.workflow_id))
        .map((sl) => String(sl.swimlane_id))
    );
    setValue(
      "swimlane_ids",
      (getValues("swimlane_ids") || []).filter((id) => keptSwimlaneIds.has(id))
    );
  };

  // Fetch roles when modal opens
  useEffect(() => {
    fetchRoles({ params: { page: 1, limit: 100 } });
    workSpaceService
      .getActiveBoards()
      .then(({ data }) => setActiveBoards(data?.data || []))
      .catch(() => setActiveBoards([]));
    getPorts({ params: { limit: 1000 } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset other fields immediately when showModal changes (NOT role)
  useEffect(() => {
    if (showModal?.user_id) {
      reset({
        name: showModal?.name || "",
        username: showModal?.username || "",
        email: showModal?.email || "",
        phone: showModal?.phone || "",
        address: showModal?.address || "",
        roleid: "", // ✅ keep empty first, set after roles loaded
        port_id: showModal?.port_id != null ? String(showModal.port_id) : "",
        board_ids: [],
        workflow_ids: [],
        swimlane_ids: [],
      });

      setProfileImagePreview(showModal?.avatar_path || userIcon);
      setProfileImage(null);
      setSignaturePreview(
        resolveFileUrl(
          showModal?.signature_url || showModal?.signature_path || showModal?.signature
        )
      );
      setSignatureFile(null);
      setRemoveSignature(false);
    } else {
      reset({
        phone: "",
        name: "",
        username: "",
        email: "",
        roleid: "",
        port_id: "",
        board_ids: [],
        workflow_ids: [],
        swimlane_ids: [],
        address: "",
      });

      setProfileImagePreview(userIcon);
      setProfileImage(null);
      setSignaturePreview(null);
      setSignatureFile(null);
      setRemoveSignature(false);
    }
  }, [showModal, reset]);

  // ✅ SET ROLE ONLY AFTER ROLES LOADED
  useEffect(() => {
    if (!showModal?.user_id) return; // only for edit
    if (!isRolesReady) return;

    const incomingRoleId = String(showModal?.role_id || "");
    if (!incomingRoleId) return;

    const exists = roleOptions.some((r) => r.id === incomingRoleId);
    if (!exists) return;

    // avoid extra setValue if already set
    const current = String(getValues("roleid") || "");
    if (current !== incomingRoleId) {
      setValue("roleid", incomingRoleId, { shouldValidate: true });
    }
  }, [showModal?.user_id, showModal?.role_id, isRolesReady, roleOptions, setValue, getValues]);

  // Pre-fill boards on edit once boards are loaded
  useEffect(() => {
    if (!showModal?.user_id) return;

    const incomingBoardIds = toIdArray(showModal?.board_ids).filter((id) =>
      boardSelectOptions.some((b) => b.value === id)
    );
    if (!incomingBoardIds.length) return;

    if ((getValues("board_ids") || []).join(",") !== incomingBoardIds.join(",")) {
      setValue("board_ids", incomingBoardIds, { shouldValidate: true });
    }
  }, [showModal?.user_id, showModal?.board_ids, boardSelectOptions, setValue, getValues]);

  // Load workflows for all selected boards
  useEffect(() => {
    getWorkflowsByBoards({ boardIds: boardIdsKey ? boardIdsKey.split(",") : [] });
  }, [boardIdsKey, getWorkflowsByBoards]);

  // Pre-fill workflows on edit once the boards' workflows are loaded
  useEffect(() => {
    if (!showModal?.user_id) return;
    if (!isWorkflowsReady) return;

    const incomingWorkflowIds = toIdArray(showModal?.workflow_ids).filter((id) =>
      workflowSelectOptions.some((w) => w.value === id)
    );
    if (!incomingWorkflowIds.length) return;

    if ((getValues("workflow_ids") || []).join(",") !== incomingWorkflowIds.join(",")) {
      setValue("workflow_ids", incomingWorkflowIds, { shouldValidate: true });
    }
  }, [showModal?.user_id, showModal?.workflow_ids, isWorkflowsReady, workflowSelectOptions, setValue, getValues]);

  // Load swimlanes for all selected workflows
  useEffect(() => {
    getSwimlanesByWorkflows({ workflowIds: workflowIdsKey ? workflowIdsKey.split(",") : [] });
  }, [workflowIdsKey, getSwimlanesByWorkflows]);

  // Pre-fill swimlanes on edit once the workflows' swimlanes are loaded
  useEffect(() => {
    if (!showModal?.user_id) return;
    if (!isSwimlanesReady) return;

    const incomingSwimlaneIds = toIdArray(showModal?.swimlane_ids).filter((id) =>
      swimlaneSelectOptions.some((s) => s.value === id)
    );
    if (!incomingSwimlaneIds.length) return;

    if ((getValues("swimlane_ids") || []).join(",") !== incomingSwimlaneIds.join(",")) {
      setValue("swimlane_ids", incomingSwimlaneIds, { shouldValidate: true });
    }
  }, [showModal?.user_id, showModal?.swimlane_ids, isSwimlanesReady, swimlaneSelectOptions, setValue, getValues]);

  useEffect(() => {
    const usernameInput = (watchedUsername || "").trim();

    if (!usernameInput) {
      if (!showModal?.user_id) {
        setValue("username", "", { shouldValidate: true });
      }
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const { data } = await Gateway.post("/users/suggest_username", {
          name: usernameInput,
        });

        const suggestion = data?.suggestion || "";
        if (!suggestion) return;

        const currentUsername = String(getValues("username") || "");
        const existingUsername = String(showModal?.username || "");

        if (!currentUsername || currentUsername === existingUsername) {
          setValue("username", suggestion, { shouldValidate: true });
        }
      } catch (error) {
        void error;
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [watchedUsername, showModal?.user_id, showModal?.username, getValues, setValue]);

  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setProfileImage(file);
      const reader = new FileReader();
      reader.onloadend = () => setProfileImagePreview(reader.result);
      reader.readAsDataURL(file);
    }
  };

  const handleSignatureSelect = (file) => {
    setSignatureFile(file);
    setRemoveSignature(false);
    const reader = new FileReader();
    reader.onloadend = () => setSignaturePreview(reader.result);
    reader.readAsDataURL(file);
  };

  const handleSignatureRemove = () => {
    setSignatureFile(null);
    setSignaturePreview(null);
    // Only an existing signature needs a server-side removal
    setRemoveSignature(
      Boolean(
        showModal?.user_id &&
          (showModal?.signature_url || showModal?.signature_path || showModal?.signature)
      )
    );
  };

  const onSubmit = async (data) => {
    try {
      const formData = new FormData();

      formData.append("name", data.name);
      formData.append("username", data.username);
      formData.append("email", data.email || "");
      formData.append("phone", data.phone);
      formData.append("address", data.address || "");
      formData.append("roleid", data.roleid);
      formData.append("port_id", data.port_id || "");
      formData.append("board_ids", JSON.stringify((data.board_ids || []).map(Number)));
      formData.append("swimlane_ids", JSON.stringify((data.swimlane_ids || []).map(Number)));

      if (profileImage) {
        formData.append("profileimg", profileImage);
      } else if (showModal?.user_id && showModal?.avatar_path) {
        // NOTE: if backend expects FILE only, remove this else-if
        formData.append("profileimg", showModal.avatar_path);
      }

      if (signatureFile) {
        formData.append("signature", signatureFile);
      } else if (removeSignature) {
        formData.append("remove_signature", 1);
      }

      if (showModal?.user_id) {
        await updateUser({
          id: showModal?.user_id,
          formData,
          cb: () => {
            closeModal();
            onSuccess && onSuccess();
          },
        });
      } else {
        await createUser({
          formData,
          cb: () => {
            closeModal();
            onSuccess && onSuccess();
          },
        });
      }
    } catch (error) {
      void error;
    }
  };

  const renderHeader = () => (
    <>
      <h1 className="modal-title">
        {showModal?.user_id ? "Edit User" : "Add User"}
      </h1>
    </>
  );

  const renderBody = () => (
    <div className="modal-body">
      <div className="lead-form">
        <form id="userForm" onSubmit={handleSubmit(onSubmit)}>
          {/* ===== Avatar Upload ===== */}
          <div className="d-flex justify-content-center mb-4">
            <div className="avatar-outer">
              <div className="avatar-wrapper">
                <img
                  src={profileImagePreview}
                  alt="User Avatar"
                  className="avatar-image"
                />
              </div>
              <label htmlFor="avatarUpload" className="avatar-edit-icon">
                <img src={edit} alt="Edit" className="avatar-edit-pencil" />
              </label>

              <input
                type="file"
                id="avatarUpload"
                className="d-none"
                accept="image/*"
                onChange={handleImageChange}
              />
            </div>
          </div>

          {/* ===== Name + Board ===== */}
          <div className="mb-lg-3 mb-sm-0">
            <div className="row g-3">
              {/* NAME */}
              <div className="col-lg-6 col-sm-12">
                <div className="form-field">
                  <div className="form-floating desig-inp">
                    <input
                      type="text"
                      className={`form-control ${errors.name ? "is-invalid" : ""}`}
                      placeholder="Name"
                      autoComplete="off"
                      {...register("name", {
                        required: "Name is required",
                      })}
                    />
                    <label>
                      Name <span className="text-danger">*</span>
                    </label>
                  </div>
                  {errors.name && (
                    <span className="field-error">
                      {errors.name.message}
                    </span>
                  )}
                </div>
              </div>

              {/* BOARD */}
              <div className="col-lg-6 col-sm-12">
                <div className="form-field">
                  <div className="phone-wrapper">
                    <label className="phone-label">Board</label>
                    <Controller
                      name="board_ids"
                      control={control}
                      render={({ field }) => (
                        <PremiumSelect
                          isMulti
                          showSelectAll
                          className="premium-select--multi"
                          value={field.value || []}
                          onChange={(e) => {
                            const nextBoardIds = e.target.value;
                            field.onChange(nextBoardIds);
                            // Drop workflows that belonged to a deselected board
                            const keptWorkflowIds = new Set(
                              boardsWorkflows
                                .filter((wf) => nextBoardIds.includes(wf.board_id))
                                .map((wf) => String(wf.workflow_id))
                            );
                            const nextWorkflowIds = (getValues("workflow_ids") || []).filter(
                              (id) => keptWorkflowIds.has(id)
                            );
                            setValue("workflow_ids", nextWorkflowIds);
                            // ...and swimlanes that belonged to a dropped workflow
                            pruneSwimlanes(nextWorkflowIds);
                          }}
                          options={boardSelectOptions}
                          placeholder={
                            boardSelectOptions.length ? "Select Boards" : "Loading boards..."
                          }
                          searchPlaceholder="Search board..."
                          disabled={!boardSelectOptions.length}
                          hasError={Boolean(errors.board_ids)}
                          menuPortalTarget={
                            typeof document !== "undefined"
                              ? document.body
                              : undefined
                          }
                          menuClassName="user-modal-premium-select-menu"
                        />
                      )}
                    />
                  </div>
                  {errors.board_ids && (
                    <span className="field-error">
                      {errors.board_ids.message}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ===== Username + Workflow ===== */}
          <div className="mb-lg-3 mb-sm-0">
            <div className="row g-3">
              <div className="col-lg-6 col-sm-12">
                <div className="form-field">
                  <div className="form-floating desig-inp">
                    <input
                      type="text"
                      className={`form-control ${errors.username ? "is-invalid" : ""}`}
                      placeholder="Username"
                      {...register("username")}
                    />
                    <label>Username</label>
                  </div>
                  {errors.username && (
                    <span className="field-error">
                      {errors.username.message}
                    </span>
                  )}
                </div>
              </div>

              <div className="col-lg-6 col-sm-12">
                <div className="form-field">
                  <div className="phone-wrapper">
                    <label className="phone-label">Workflow</label>
                    <Controller
                      name="workflow_ids"
                      control={control}
                      render={({ field }) => (
                        <PremiumSelect
                          isMulti
                          showSelectAll
                          className="premium-select--multi"
                          value={field.value || []}
                          onChange={(e) => {
                            const nextWorkflowIds = e.target.value;
                            field.onChange(nextWorkflowIds);
                            // Drop swimlanes that belonged to a deselected workflow
                            pruneSwimlanes(nextWorkflowIds);
                          }}
                          options={workflowSelectOptions}
                          placeholder={
                            !boardIdsKey
                              ? "Select a board first"
                              : isLoadingBoardsWorkflows
                                ? "Loading workflows..."
                                : "Select Workflows"
                          }
                          searchPlaceholder="Search workflow..."
                          disabled={!isWorkflowsReady}
                          hasError={Boolean(errors.workflow_ids)}
                          menuPortalTarget={
                            typeof document !== "undefined"
                              ? document.body
                              : undefined
                          }
                          menuClassName="user-modal-premium-select-menu"
                        />
                      )}
                    />
                  </div>
                  {errors.workflow_ids && (
                    <span className="field-error">
                      {errors.workflow_ids.message}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

              {/* ===== Email + Swimlane ===== */}
          <div className="mb-lg-3 mb-sm-0">
            <div className="row g-3">
              <div className="col-lg-6 col-sm-12">
                <div className="form-field">
                  <div className="form-floating desig-inp">
                    <input
                      type="email"
                      className={`form-control ${errors.email ? "is-invalid" : ""}`}
                      placeholder="Email"
                      autoComplete="off"
                      {...register("email", {
                        pattern: {
                          value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                          message: "Enter a valid email",
                        },
                      })}
                    />
                    <label>Email</label>
                  </div>
                  {errors.email && (
                    <span className="field-error">
                      {errors.email.message}
                    </span>
                  )}
                </div>
              </div>

              <div className="col-lg-6 col-sm-12">
                <div className="form-field">
                  <div className="phone-wrapper">
                    <label className="phone-label">Swimlane</label>
                    <Controller
                      name="swimlane_ids"
                      control={control}
                      render={({ field }) => (
                        <PremiumSelect
                          isMulti
                          showSelectAll
                          className="premium-select--multi"
                          value={field.value || []}
                          onChange={(e) => field.onChange(e.target.value)}
                          options={swimlaneSelectOptions}
                          placeholder={
                            !workflowIdsKey
                              ? "Select a workflow first"
                              : isLoadingWorkflowsSwimlanes
                                ? "Loading swimlanes..."
                                : swimlaneSelectOptions.length
                                  ? "Select Swimlanes"
                                  : "No swimlanes found"
                          }
                          searchPlaceholder="Search swimlane..."
                          disabled={!isSwimlanesReady}
                          hasError={Boolean(errors.swimlane_ids)}
                          menuPortalTarget={
                            typeof document !== "undefined"
                              ? document.body
                              : undefined
                          }
                          menuClassName="user-modal-premium-select-menu"
                        />
                      )}
                    />
                  </div>
                  {errors.swimlane_ids && (
                    <span className="field-error">
                      {errors.swimlane_ids.message}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ===== Role + Phone ===== */}
          <div className="mb-lg-3 mb-sm-0">
            <div className="row g-3">
              <div className="col-lg-6 col-sm-12">
                <div className="form-field">
                  <div className="phone-wrapper">
                    <label className="phone-label">
                      User Role <span className="text-danger">*</span>
                    </label>
                    <Controller
                      name="roleid"
                      control={control}
                      rules={{ required: "User role is required" }}
                      render={({ field }) => (
                        <PremiumSelect
                          value={field.value != null ? String(field.value) : ""}
                          onChange={(e) => field.onChange(e.target.value)}
                          options={roleSelectOptions}
                          placeholder={
                            isLoadingRoles ? "Loading roles..." : "Select User Role"
                          }
                          searchPlaceholder="Search role..."
                          disabled={!isRolesReady}
                          hasError={Boolean(errors.roleid)}
                          menuPortalTarget={
                            typeof document !== "undefined"
                              ? document.body
                              : undefined
                          }
                          menuClassName="user-modal-premium-select-menu"
                        />
                      )}
                    />
                  </div>
                  {errors.roleid && (
                    <span className="field-error">
                      {errors.roleid.message}
                    </span>
                  )}
                </div>
              </div>
              <div className="col-lg-6 col-sm-12">
                <div className="form-field">
                  <div className="phone-wrapper">
                    <label className="phone-label">Phone</label>

                    <Controller
                      name="phone"
                      control={control}
                      rules={{
                        validate: (value) => {
                          if (!value) return true;
                          const digits = (value || "").replace(/\D/g, "");
                          return digits.length >= 7 || "Enter a valid phone number";
                        },
                      }}
                      render={({ field }) => (
                        <PhoneInput
                          {...field}
                          country="sa"
                          enableSearch
                          inputClass="phone-input"
                          buttonClass="phone-flag"
                        />
                      )}
                    />
                  </div>
                  {errors.phone && (
                    <span className="field-error">
                      {errors.phone.message}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* ===== Port + Address ===== */}
          <div className="mb-lg-3 mb-sm-0">
            <div className="row g-3">
              <div className="col-lg-6 col-sm-12">
                <div className="form-field">
                  <div className="phone-wrapper">
                    <label className="phone-label">Port</label>
                    <Controller
                      name="port_id"
                      control={control}
                      render={({ field }) => (
                        <PremiumSelect
                          value={field.value != null ? String(field.value) : ""}
                          onChange={(e) => field.onChange(e.target.value)}
                          options={portSelectOptions}
                          placeholder={
                            isLoadingPorts || ports === null ? "Loading ports..." : "Select Port"
                          }
                          searchPlaceholder="Search port..."
                          disabled={isLoadingPorts || ports === null}
                          menuPortalTarget={
                            typeof document !== "undefined"
                              ? document.body
                              : undefined
                          }
                          menuClassName="user-modal-premium-select-menu"
                        />
                      )}
                    />
                  </div>
                </div>
              </div>

              <div className="col-lg-6 col-sm-12">
                <div className="form-field">
                  <div className="form-floating desig-inp">
                    <textarea
                      className="form-control address-textarea"
                      placeholder="Address"
                      {...register("address")}
                    />
                    <label>Address</label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ===== Signature ===== */}
          <div className="mb-lg-3 mb-sm-0">
            <div className="row g-3">
              <div className="col-lg-6 col-sm-12">
                <SignatureUpload
                  compact
                  previewUrl={signaturePreview}
                  onSelect={handleSignatureSelect}
                  onRemove={handleSignatureRemove}
                />
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );

  const renderFooter = () => (
    <div className="modal-footer">
      <button
        type="button"
        className="btn btn-outline"
        onClick={closeModal}
        disabled={addEditLoader}
      >
        Close
      </button>

      <button
        type="submit"
        form="userForm"
        className="btn btn-primary"
        disabled={addEditLoader}
      >
        {addEditLoader ? (
          <div className="spinner-border spinner-border-sm" role="status">
            <span className="visually-hidden">Loading...</span>
          </div>
        ) : showModal?.user_id ? (
          "Update"
        ) : (
          "Save"
        )}
      </button>
    </div>
  );

  return (
    <CustomModal
      className="user-modal-sm add-edit-user-modal"
      dialgName="modal-dialog modal-dialog-centered"
      show={!!showModal}
      closeModal={() => closeModal(null)}
      body={renderBody()}
      footer={renderFooter()}
      header={renderHeader()}
    />
  );
}