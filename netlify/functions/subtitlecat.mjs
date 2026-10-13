import {subtitleCatRoute} from '../../server/subtitlecat.js';
export default request=>subtitleCatRoute(request);
export const config={path:['/api/subtitlecat/search','/api/subtitlecat/load']};
