import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

/**
 * Write actions on a People Power service request. Only the actions in the
 * API contract are forwarded; the backend checks the permission for each
 * (pp_requests.assign / pp_requests.deliver).
 */
const ACTIONS = new Set([
  "assign",
  "status",
  "review",
  "letter",
  "send-letter",
  "messages",
  "notes",
  "refund",
])

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["POST"])) return

  const id = String(req.query.id || "")
  const action = String(req.query.action || "")
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    return res.status(400).json({ message: "Invalid request id" })
  }
  if (!ACTIONS.has(action)) {
    return res.status(404).json({ message: "Unknown action" })
  }
  return forwardToAdminApi(req, res, {
    path: `/pp-requests/${encodeURIComponent(id)}/${action}`,
    method: "POST",
    body: req.body ?? {},
  })
}
