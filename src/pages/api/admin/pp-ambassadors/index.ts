import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

/** People Power ambassador applications (pp_ambassadors.view, enforced by the backend). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["GET"])) return

  const { status, q, page, limit } = req.query
  return forwardToAdminApi(req, res, {
    path: "/pp-ambassadors",
    method: "GET",
    query: { status, q, page, limit },
  })
}
