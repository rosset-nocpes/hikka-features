import type { OwnWidget } from '../../core/home-widgets/widget';

import { HomeWidgetFeature } from '../../core/home-widgets/home-widget';
import FriendsActivityBlock, { BLOCK_TITLE } from './friends-activity-block';

/**
 * "Friends' activity", what they watch and read: a homepage widget among
 * hikka.io's own, shown while there is something to show.
 */
export default class FriendsActivityFeature extends HomeWidgetFeature {
  readonly id = 'friends-activity';
  protected readonly widget: OwnWidget = {
    title: BLOCK_TITLE,
    icon: 'users',
    settings: 'friendsActivity',
  };

  protected renderWidget() {
    return <FriendsActivityBlock />;
  }
}
