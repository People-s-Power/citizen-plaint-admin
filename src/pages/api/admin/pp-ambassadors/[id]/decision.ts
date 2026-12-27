import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

/** Approve / reject an ambassador application (pp_ambassadors.manage). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["POST"])) return

  const id = String(req.query.id || "")
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    return res.status(400).json({ message: "Invalid application id" })
  }
  const { status, note } = req.body || {}
  if (status !== "approved" && status !== "rejected") {
    return res.status(400).json({ message: "status must be approved or rejected" })
  }
  return forwardToAdminApi(req, res, {
    path: `/pp-ambassadors/${encodeURIComponent(id)}/decision`,
    method: "POST",
    body: { status, note: typeof note === "string" && note.trim() ? note.trim().slice(0, 1000) : undefined },
  })
}
