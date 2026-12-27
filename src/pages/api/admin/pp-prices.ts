import type { NextApiRequest, NextApiResponse } from "next"
import { forwardToAdminApi, methodGuard } from "@/lib/adminProxy"

/** People Power service prices (pp_prices.manage, enforced by the backend). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!methodGuard(req, res, ["GET", "PUT"])) return

  if (req.method === "PUT") {
    return forwardToAdminApi(req, res, {
      path: "/pp-prices",
      method: "PUT",
      body: req.body ?? {},
    })
  }
  return forwardToAdminApi(req, res, { path: "/pp-prices", method: "GET" })
}
