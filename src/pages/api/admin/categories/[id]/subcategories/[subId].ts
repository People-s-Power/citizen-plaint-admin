import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

/** Rename / regroup / reactivate (PATCH) or deactivate (DELETE = soft delete). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["PATCH", "DELETE"])) return
  const id = encodeURIComponent(String(Array.isArray(req.query.id) ? req.query.id[0] : req.query.id || ""))
  const subId = encodeURIComponent(String(Array.isArray(req.query.subId) ? req.query.subId[0] : req.query.subId || ""))
  const path = `/categories/${id}/subcategories/${subId}`
  if (req.method === "DELETE") return forwardToAdminApi(req, res, { path, method: "DELETE" })
  return forwardToAdminApi(req, res, { path, method: "PATCH", body: req.body ?? {} })
}
