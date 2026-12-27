import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

/** Rename / flags / reactivate (PATCH) or deactivate (DELETE = soft delete). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["PATCH", "DELETE"])) return
  const id = encodeURIComponent(String(Array.isArray(req.query.id) ? req.query.id[0] : req.query.id || ""))
  if (req.method === "DELETE") return forwardToAdminApi(req, res, { path: `/categories/${id}`, method: "DELETE" })
  return forwardToAdminApi(req, res, { path: `/categories/${id}`, method: "PATCH", body: req.body ?? {} })
}
