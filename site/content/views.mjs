// The text of the pages below /views/. The question, the findings and the pictures come from the library.
// A view that is not in this file gets a simple page from its own question, guide and channels.
//
// - title, description: for a search engine and for a link in a chat. At most 65 and 160 characters.
// - lead: who uses the view, and in which meeting.
// - read: how to read it, in three short lines.
// - not: what the picture does not show, when a reader can take a wrong decision without this line.
// - params: the values of the parameters when the page opens.
// - choose: a channel that the reader can change, and the attributes for it.
// - play: the slider that starts by itself, and its first value.
// - card: other values of the parameters for the link picture.
// - cardSize, smallSize: the size of the drawing in the link picture and in the small picture, when
//   the usual one leaves out too much.
// - ground: a colour behind the view, when its own colour is too plain for a page.
// - wide: the view is above the text, not beside it.
// - phone: the size and the names of the drawing in a narrow window. A tall drawing has larger text.
//   `pan` lets a wide drawing scroll in its box.
// - columns: the columns of the bakery that open the view. `optional` are the ones that it can open
//   without, and `extra` are columns that add more but are not in the sheet.
// - low: the drawing of the bakery needs less height.
// - bakery: the size of the drawing of the bakery, and the size in a narrow window, when the usual
//   one is too narrow for the shapes.
// - model: the smallest model, for a view that a sheet cannot open.
// - sample: the sample model of the page, when it is not the first one that opens the view.
// - wait: the words on a button, and a line beside it. The live view of a large sample comes only when
//   the reader asks for it.
// - search: a field above the view that finds a capability on all levels.
// - other: when this is the wrong view, and which view to take.
// - find: the words that people in companies use for this question. /views/ and its test read them.

import change from './views/change.mjs'
import connection from './views/connection.mjs'
import overview from './views/overview.mjs'
import quality from './views/quality.mjs'
import strategy from './views/strategy.mjs'

export { bakery, columns } from './views/sheet.mjs'

export const pages = { ...overview, ...quality, ...strategy, ...connection, ...change }
