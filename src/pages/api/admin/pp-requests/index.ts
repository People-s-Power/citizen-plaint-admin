import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

/** People Power service requests queue (pp_requests.view, enforced by the backend). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["GET"])) return

  const { status, type, q, page, limit } = req.query
  return forwardToAdminApi(req, res, {
    path: "/pp-requests",
    method: "GET",
    query: { status, type, q, page, limit },
  })
}
