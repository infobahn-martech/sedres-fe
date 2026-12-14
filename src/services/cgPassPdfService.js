import Gateway from "../gateway/gateway";

/** POST task_card/generate_cg_pass_pdf — { call_id, card_id, role_id, task_id, html } */
const generate = (payload) => Gateway.post("task_card/generate_cg_pass_pdf", payload);

export default { generate };
