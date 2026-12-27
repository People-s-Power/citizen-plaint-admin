import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

/** One People Power service request: { request, user, petition }. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["GET"])) return

  const id = String(req.query.id || "")
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    return res.status(400).json({ message: "Invalid request id" })
  }
  return forwardToAdminApi(req, res, {
    path: `/pp-requests/${encodeURIComponent(id)}`,
    method: "GET",
  })
}
