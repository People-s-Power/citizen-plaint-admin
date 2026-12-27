import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

/** Adds the site's missing default categories (never overwrites edits). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["POST"])) return
  return forwardToAdminApi(req, res, { path: "/categories/seed", method: "POST", body: req.body ?? {} })
}
