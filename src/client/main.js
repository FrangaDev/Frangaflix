import { createInbox } from './features/library/inbox.js';
// @ts-check
import { mountRailDrag } from './features/catalog/rail-drag.js';
import { mountAppearance } from './core/appearance.js';
import { mountInstall } from './core/install.js';
import { createAccount, createPasswords } from './features/account/index.js';
import {
  createCatalog,
  createMetadata,
  createFilters,
  createPlayAction,
  createSearchMatch,
  createSuggestions,
  createHeader,
  createDetails,
  createSagas,
} from './features/catalog/index.js';
import { createNewEpisodes, createSeries } from './features/series/index.js';
import { createControls } from './features/player/controls.js';
import { createSettings } from './features/player/settings.js';
import { createServers } from './features/player/servers.js';
import { createAspectRatio } from './features/player/aspect-ratio.js';
import { createDownloads } from './features/player/downloads.js';
import { createSources } from './features/player/sources.js';
import { createExtractors } from './features/player/extractors.js';
import { createSourceHealth } from './features/player/health.js';
import { lazyPlayer } from './features/player/lazy.js';

import {
  createOpenSubtitles,
  createSubtitleCat,
  createCaptions,
  createSubtitleMatch,
  createSubtitleMemory,
  createTiming,
} from './features/subtitles/index.js';
import { createCast } from './features/cast/index.js';
import { createTVMode } from './features/tv-mode/index.js';
import { createBackups } from './features/library/index.js';
import { createPreferences } from './core/preferences.js';
import { createPlaybackState } from './core/playback-state.js';
import { createDom } from './core/dom.js';
import { createStore } from './core/store.js';
import { createMedia } from './core/media.js';
import { createApi } from './core/api.js';
import { createRouter } from './core/router.js';
import './styles/index.css';

// La composición mantiene dependencias tardías sin publicar servicios en window.
let catalog,
  dom,
  store,
  media,
  api,
  router,
  account,
  passwords,
  preferences,
  resume,
  metadata,
  filters,
  playAction,
  searchMatch,
  suggestions,
  header,
  details,
  sagas,
  newEpisodes,
  series,
  player,
  controls,
  settings,
  servers,
  aspectRatio,
  downloads,
  sources,
  extractors,
  sourceHealth,
  openSubtitles,
  subtitleCat,
  captions,
  subtitleMatch,
  subtitleMemory,
  timing,
  cast;
window.__onGCastApiAvailable = (available) => {
  if (available) cast?.initialize();
};
function loadHls() {
  if (window.Hls) return;
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/vendor/hls.min.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('No pudimos cargar el reproductor HLS.'));
    document.head.append(script);
  });
}
dom = createDom();
api = createApi();
router = createRouter();
media = createMedia({
  get metadata() {
    return metadata;
  },
});
preferences = createPreferences(globalThis, () =>
  account?.mode === 'account' ? account.user.id : null,
);
timing = createTiming();
subtitleMemory = createSubtitleMemory();
subtitleMatch = createSubtitleMatch();
sourceHealth = createSourceHealth();
metadata = createMetadata({
  get openSubtitles() {
    return openSubtitles;
  },
  get series() {
    return series;
  },
});
series = createSeries({
  get metadata() {
    return metadata;
  },
  get openSubtitles() {
    return openSubtitles;
  },
});
filters = createFilters({
  get metadata() {
    return metadata;
  },
});
passwords = createPasswords();
resume = createPlaybackState();
const inbox = createInbox((m) => catalog.openDetail(m));
account = createAccount({
  onNotice: inbox.notice,
  get passwords() {
    return passwords;
  },
  get onSettings() {
    return (settings) => sources?.setTransportPolicy(settings);
  },
});
const manage = document.createElement('button');
manage.type = 'button';
manage.dataset.accountAdmin = '';
manage.textContent = 'Abrir administración ↗';
manage.hidden = true;
document.getElementById('account-dialog').append(manage);
const showAdminLink = () => {
  manage.hidden = account.mode !== 'account' || account.user?.isAdmin !== true;
};
manage.onclick = () => {
  if (account.user?.isAdmin) window.open('/admin/', '_blank', 'noopener');
};
window.addEventListener('frangaflix:library-updated', showAdminLink);
account.ready.then(showAdminLink);
searchMatch = createSearchMatch();
playAction = createPlayAction();
store = createStore({
  get account() {
    return account;
  },
  get dom() {
    return dom;
  },
  get preferences() {
    return preferences;
  },
});
catalog = createCatalog({
  get metadata() {
    return metadata;
  },
  get account() {
    return account;
  },
  get api() {
    return api;
  },
  get details() {
    return details;
  },
  get dom() {
    return dom;
  },
  get filters() {
    return filters;
  },
  get getNext() {
    return details?.getNext;
  },
  get media() {
    return media;
  },
  get newEpisodes() {
    return newEpisodes;
  },
  get playAction() {
    return playAction;
  },
  get player() {
    return player;
  },
  get preferences() {
    return preferences;
  },
  get router() {
    return router;
  },
  get sagas() {
    return sagas;
  },
  get searchMatch() {
    return searchMatch;
  },
  get store() {
    return store;
  },
  get suggestions() {
    return suggestions;
  },
});
extractors = createExtractors();
sources = createSources({
  browserEnrichment: true,
  identify: (media, signal) => openSubtitles.identify(media, signal),
  get extractors() {
    return extractors;
  },
  get servers() {
    return servers;
  },
  get sourceHealth() {
    return sourceHealth;
  },
});
// La sesión puede haber llegado antes de crear las fuentes.
sources.setTransportPolicy(account.settings);
openSubtitles = createOpenSubtitles();
subtitleCat = createSubtitleCat();
captions = createCaptions({
  get controls() {
    return controls;
  },
  get settings() {
    return settings;
  },
});
downloads = createDownloads();
aspectRatio = createAspectRatio({
  get preferences() {
    return preferences;
  },
  get settings() {
    return settings;
  },
});
settings = createSettings({
  get aspectRatio() {
    return aspectRatio;
  },
  get captions() {
    return captions;
  },
  get cast() {
    return cast;
  },
  get downloads() {
    return downloads;
  },
  get player() {
    return player;
  },
});
controls = createControls({
  seriesId: (media) => series.cached(media),
  get metadata() {
    return metadata;
  },
  get captions() {
    return captions;
  },
  get cast() {
    return cast;
  },
  get preferences() {
    return preferences;
  },
  get settings() {
    return settings;
  },
});
cast = createCast({
  get controls() {
    return controls;
  },
  get servers() {
    return servers;
  },
  get settings() {
    return settings;
  },
  get sources() {
    return sources;
  },
});
servers = createServers({
  get controls() {
    return controls;
  },
  get player() {
    return player;
  },
  get sources() {
    return sources;
  },
});
player = lazyPlayer(
  async () => {
    const [{ createPlayer, createInlineSourceLab }] = await Promise.all([
      import('./features/player/index.js'),
      loadHls(),
    ]);
    const instance = createPlayer({
      get account() {
        return account;
      },
      get aspectRatio() {
        return aspectRatio;
      },
      get captions() {
        return captions;
      },
      get cast() {
        return cast;
      },
      get controls() {
        return controls;
      },
      get getNext() {
        return details?.getNext;
      },
      get metadata() {
        return metadata;
      },
      get openSubtitles() {
        return openSubtitles;
      },
      get preferences() {
        return preferences;
      },
      get resume() {
        return resume;
      },
      get servers() {
        return servers;
      },
      get settings() {
        return settings;
      },
      get sourceHealth() {
        return sourceHealth;
      },
      get sources() {
        return sources;
      },
      get subtitleCat() {
        return subtitleCat;
      },
      get subtitleMatch() {
        return subtitleMatch;
      },
      get subtitleMemory() {
        return subtitleMemory;
      },
      get timing() {
        return timing;
      },
    });
    createInlineSourceLab({ player: instance, sources });
    player = instance;
    return instance;
  },
  (message) => {
    dom.$('player-status').textContent = message;
  },
);
createBackups({
  preferences,
  get account() {
    return account;
  },
  get captions() {
    return captions;
  },
  get metadata() {
    return metadata;
  },
  get resume() {
    return resume;
  },
  get sourceHealth() {
    return sourceHealth;
  },
  get store() {
    return store;
  },
});
details = createDetails({
  api,
  preferences,
  get account() {
    return account;
  },
  get cast() {
    return cast;
  },
  get catalog() {
    return catalog;
  },
  get getNext() {
    return details?.getNext;
  },
  get media() {
    return media;
  },
  get metadata() {
    return metadata;
  },
  get store() {
    return store;
  },
  get timing() {
    return timing;
  },
});
sagas = createSagas({
  get catalog() {
    return catalog;
  },
  get metadata() {
    return metadata;
  },
  get store() {
    return store;
  },
});
newEpisodes = createNewEpisodes({
  inbox,
  get catalog() {
    return catalog;
  },
  get metadata() {
    return metadata;
  },
});
suggestions = createSuggestions({
  onChoose: () => header?.close(),
  get account() {
    return account;
  },
  get catalog() {
    return catalog;
  },
  get media() {
    return media;
  },
  get searchMatch() {
    return searchMatch;
  },
});
header = createHeader({ suggestions });
createTVMode({
  get cast() {
    return cast;
  },
  get catalog() {
    return catalog;
  },
  get controls() {
    return controls;
  },
});
mountInstall(window);
mountAppearance(account);
mountRailDrag(document);
catalog.start();

document.getElementById('live-tv-link')?.addEventListener('click', () => location.assign('/tv/'));
