import {castRoute} from '../../server/cast.js';
export default request=>castRoute(request);
export const config={path:['/api/cast/prepare','/api/cast/media','/api/cast/subtitle']};
