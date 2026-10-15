// Account persistence is implemented with Cloudflare D1. Keep legacy Netlify
// deployments explicitly in local-only mode instead of showing a broken login.
export default () => Response.json({code:'NOT_CONFIGURED',error:'Las cuentas requieren Cloudflare Pages y D1.'},{status:503,headers:{'Cache-Control':'no-store'}});
export const config={path:['/api/account/session']};
