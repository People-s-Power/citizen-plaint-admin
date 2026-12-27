import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["PUT"])) return
  return forwardToAdminApi(req, res, { path: "/categories/reorder", method: "PUT", body: req.body ?? {} })
}
