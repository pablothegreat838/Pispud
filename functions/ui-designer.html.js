import { servePanelPage } from "./_utils/auth.js";

export async function onRequest(context) {
  return servePanelPage(context);
}
