import {openSubtitlesRoute} from '../../server/opensubtitles.js';
export default request=>openSubtitlesRoute(request);
export const config={path:['/api/opensubtitles/search','/api/opensubtitles/load']};
