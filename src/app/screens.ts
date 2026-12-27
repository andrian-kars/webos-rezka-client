import { bookmarksScreen } from '../features/bookmarks/bookmarks';
import { cardsScreen, catalogScreen } from '../features/browse/cards';
import { detailsScreen } from '../features/details/details';
import { homeScreen } from '../features/home/shelves';
import { personScreen } from '../features/person/person';
import { searchScreen } from '../features/search/search';
import { profileScreen } from '../features/session/session';
import { updatesScreen } from '../features/updates/updates';
import { registerScreens } from './router';

registerScreens({
  home: homeScreen,
  search: searchScreen,
  catalog: catalogScreen,
  collections: cardsScreen,
  bookmarks: bookmarksScreen,
  continue: cardsScreen,
  updates: updatesScreen,
  details: detailsScreen,
  person: personScreen,
  profile: profileScreen,
  settings: {},
});
