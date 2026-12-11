/*
 * Copyright © 2026 Metreeca srl
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type { Task } from "@grafctory/flow";
import { items } from "@grafctory/flow/feeds";
import { process } from "./csv.core.js";
import type { Record } from "./index.js";


////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/**
 * Creates a CSV parser.
 *
 * The task converts a feed of CSV documents into a feed of records, one {@link Record} per data row, so that downstream
 * tasks work on structured data rather than on text.
 *
 * Each document is given either as text or as a response carrying it in its body. A response without a body produces
 * no records.
 *
 * Response bodies are decoded with the `charset` parameter of their content type. If no charset is stated, bodies are
 * decoded as UTF-8 rather than as the US-ASCII default of `text` media types, since UTF-8 is the encoding CSV sources
 * use in practice. A leading byte order mark is stripped, both from text and from bodies in a Unicode charset.
 *
 * Sources often serve CSV as `text/plain` or under vendor types. A response with a content type other than `text/csv`
 * or `application/csv` is therefore logged as a warning and parsed anyway. A response with a charset the platform can't
 * decode is also logged as a warning, and its body is then decoded as UTF-8 instead.
 *
 * Markup is the exception. A response served as `text/html` or `application/xhtml+xml` is almost always an error page
 * rather than a mis-declared document. Its lines would read as records, so the response is rejected rather than parsed.
 *
 * An unsuccessful response, with a status outside the 2xx range, is never read as a document. Its body describes a
 * failure rather than the requested resource. The feed fails on such a response whatever the `lenient` option states.
 *
 * > [!NOTE]
 * >
 * > - **Incremental**: each record is emitted as soon as it is parsed, so endless sources are processed for as long as
 * >   the feed is consumed.
 * > - **Streaming**: documents are drawn one at a time and response bodies are read as records are requested, so
 * >   resources of any size are processed without being held in memory, and a consumer that stops early releases the
 * >   source. Documents given as text are parsed in one go, and part of a body may be read ahead of the records
 * >   actually consumed.
 * > - **Stateless**: each document is parsed independently, including its own header row, so the result doesn't
 * >   depend on how the feed is split across nested feeds or runs.
 *
 * > [!WARNING]
 * >
 * > Malformed records fail the feed by default, so that a damaged source is never mistaken for a complete one. Some of
 * > the records preceding the malformed one may already have been emitted when the feed fails.
 * >
 * > A crawl that can afford to lose a record sets `lenient`. Malformed records are then skipped and logged as warnings,
 * > and the feed runs to completion. A quoting error skips more than its own record, though. A quote left unclosed, or
 * > followed by anything but a delimiter, opens a field that runs to the end of the document. The rest of the document
 * > is then skipped along with the malformed record, and parsing resumes with the next document.
 *
 * @typeParam R The type of the records produced; field values are emitted as parsed and are not validated against it
 *
 * @param options The parsing options
 * @param options.lenient Skips malformed records, and responses served as markup, with a warning rather than failing
 *                        the feed; unsuccessful responses fail it all the same; defaults to `false`
 * @param options.header Reads the first row of each document as column labels, keying records by label rather than by
 *                       positional index; defaults to `false`
 * @param options.skip Skips lines without content, either empty or containing delimiters only; a row with at least one
 *                     non-blank field is kept; defaults to `false`
 * @param options.trim Strips surrounding whitespace from field values and column labels, quoted values included; a
 *                     field left blank after trimming is `undefined` rather than an empty string; defaults to `false`
 * @param options.flex Emits records whose field count doesn't match the header rather than treating them as malformed;
 *                     missing fields are left out and fields beyond the header are discarded; defaults to `false`
 * @param options.quote The character wrapping field values; defaults to `"` if unset or empty
 * @param options.delimiter The character separating fields; defaults to `,` if unset or empty
 *
 * @returns A task converting a feed of CSV documents, given as text or as responses, into a feed of records
 *
 * @throws {@link @grafctory/http!reject.Problem Problem} While the feed is consumed, if a response is unsuccessful,
 *     with the status of the response. Unless `lenient` is set, also if a document holds a malformed record or a
 *     response is served as markup. That problem names the failure as `title`. It states status `502` and the URL of
 *     the response as `instance` for a response, or status `422` for a document given as text
 *
 * @throws {@link !Error Error} While the feed is consumed, if the source feed fails or a response body can't be read
 *
 * @see {@link https://www.rfc-editor.org/rfc/rfc4180 RFC 4180 Common Format and MIME Type for CSV Files}
 * @see {@link https://www.rfc-editor.org/rfc/rfc9110#section-8.3 RFC 9110 § 8.3 - Content-Type}
 *
 * @group Factories
 */
export function csv<R extends Record = Record>(options: {

	readonly lenient?: boolean

	readonly header?: boolean

	readonly skip?: boolean
	readonly trim?: boolean
	readonly flex?: boolean

	readonly quote?: string
	readonly delimiter?: string

} = {}): Task<string | Response, R> {

	return documents => items((async function* () {

		for await (const document of documents) {

			yield* process<R>(document, options);

		}

	})());

}
