import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["PUT"])) return
  const id = encodeURIComponent(String(Array.isArray(req.query.id) ? req.query.id[0] : req.query.id || ""))
  return forwardToAdminApi(req, res, { path: `/categories/${id}/subcategories/reorder`, method: "PUT", body: req.body ?? {} })
}
