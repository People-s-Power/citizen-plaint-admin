import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

/** Settings -> Categories: list a site's taxonomy (incl. deactivated) / add a category. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["GET", "POST"])) return
  if (req.method === "POST") return forwardToAdminApi(req, res, { path: "/categories", method: "POST", body: req.body ?? {} })
  return forwardToAdminApi(req, res, { path: "/categories", method: "GET", query: { site: req.query.site } })
}
