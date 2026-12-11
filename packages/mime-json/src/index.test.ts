/*
 * Copyright © 2020-2026 EC2U Alliance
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

import { describe, expect, it } from "vitest";
import { digest, link } from "./index.js";


describe("link", () => {

	it("returns normalised IRIs unchanged", async () => {

		expect(link("https://example.org/path")).toBe("https://example.org/path");

	});

	it("accepts relative references by default", async () => {

		expect(link("../path")).toBe("../path");

	});

	it("rejects values that are not strings", async () => {

		expect(() => link(1)).toThrow(TypeError);
		expect(() => link(null)).toThrow(TypeError);

	});

	it("rejects strings that are not identifiers", async () => {

		expect(() => link("not an iri")).toThrow(TypeError);

	});


	describe("with normalisation", () => {

		it("lowercases scheme and host", async () => {

			expect(link("HTTPS://Example.ORG/path")).toBe("https://example.org/path");

		});

		it("preserves the case of hosts under other schemes", async () => {

			expect(link("foo://Example.ORG/path")).toBe("foo://Example.ORG/path");

		});

		it("preserves the case of path, query and fragment", async () => {

			expect(link("https://example.org/Path?Query#Fragment")).toBe("https://example.org/Path?Query#Fragment");

		});

		it("lowercases the scheme of opaque identifiers", async () => {

			expect(link("URN:Example:Alpha", "absolute")).toBe("urn:Example:Alpha");

		});

		it("drops default ports", async () => {

			expect(link("https://example.org:443/path")).toBe("https://example.org/path");

		});

		it("drops dot segments", async () => {

			expect(link("https://example.org/alpha/./beta/../gamma")).toBe("https://example.org/alpha/gamma");

		});

		it("percent-encodes non-ASCII characters", async () => {

			expect(link("https://example.org/città")).toBe("https://example.org/citt%C3%A0");

		});

		it("returns relative references as written", async () => {

			expect(link("./Alpha/../città")).toBe("./Alpha/../città");
			expect(link("/alpha/./Beta", "internal")).toBe("/alpha/./Beta");

		});

	});


	describe("with variants", () => {

		it("accepts identifiers of the given variant", async () => {

			expect(link("urn:example:alpha", "absolute")).toBe("urn:example:alpha");
			expect(link("https://example.org/path", "browsable")).toBe("https://example.org/path");

		});

		it("rejects relative references under absolute variants", async () => {

			expect(() => link("../path", "absolute")).toThrow(TypeError);
			expect(() => link("/path", "absolute")).toThrow(TypeError);

		});

		it("names the expected variant when rejecting", async () => {

			expect(() => link("not an iri")).toThrow("expected <relative IRI> value");
			expect(() => link("../path", "absolute")).toThrow("expected <absolute IRI> value");

		});

		it("accepts root-relative references under the internal variant", async () => {

			expect(link("/path", "internal")).toBe("/path");
			expect(() => link("../path", "internal")).toThrow(TypeError);

		});

		it("rejects opaque identifiers under hierarchical variants", async () => {

			expect(() => link("urn:example:alpha", "hierarchical")).toThrow(TypeError);
			expect(() => link("mailto:alpha@example.org", "browsable")).toThrow(TypeError);

		});

	});

});


describe("digest", () => {

	it("computes a lowercase hex-encoded SHA-256 digest", async () => {

		expect(digest(null)).toBe("74234e98afe7498fb5daf1f36ac2d78acc339464f950703b8c019892f982b90b"); // sha256("null")

	});

	it("digests scalars through their JSON serialisation", async () => {

		expect(digest("alpha")).toBe("902cf2b465fb076229183b408aad4014266eb9eb72d448754227adc1eeac49b9"); // sha256("\"alpha\"")

	});

	it("computes the same digest for equal values", async () => {

		expect(digest({ alpha: [1, "two", true] })).toBe(digest({ alpha: [1, "two", true] }));

	});

	it("computes distinct digests for distinct values", async () => {

		expect(digest("alpha")).not.toBe(digest("beta"));

	});

	it("distinguishes values of different types", async () => {

		expect(digest(1)).not.toBe(digest("1"));
		expect(digest(true)).not.toBe(digest("true"));
		expect(digest(null)).not.toBe(digest("null"));

	});


	describe("with objects", () => {

		it("ignores entry order", async () => {

			expect(digest({ alpha: 1, beta: 2 })).toBe(digest({ beta: 2, alpha: 1 }));

		});

		it("ignores nested entry order", async () => {

			expect(digest({ outer: { alpha: 1, beta: 2 } })).toBe(digest({ outer: { beta: 2, alpha: 1 } }));

		});

		it("ignores entry order within arrays", async () => {

			expect(digest([{ alpha: 1, beta: 2 }])).toBe(digest([{ beta: 2, alpha: 1 }]));

		});

		it("distinguishes entry names", async () => {

			expect(digest({ alpha: 1 })).not.toBe(digest({ beta: 1 }));

		});

		it("distinguishes entry values", async () => {

			expect(digest({ alpha: 1 })).not.toBe(digest({ alpha: 2 }));

		});

		it("distinguishes nesting", async () => {

			expect(digest({ alpha: { beta: 1 } })).not.toBe(digest({ alpha: 1, beta: 1 }));

		});

	});


	describe("with arrays", () => {

		it("preserves item order", async () => {

			expect(digest([1, 2])).not.toBe(digest([2, 1]));

		});

		it("distinguishes a singleton array from its item", async () => {

			expect(digest([1])).not.toBe(digest(1));

		});

	});


	describe("with values JSON doesn't record", () => {

		it("digests non-finite numbers as null", async () => {

			expect(digest(NaN)).toBe(digest(null));
			expect(digest(Infinity)).toBe(digest(null));

		});

		it("digests negative zero as zero", async () => {

			expect(digest(-0)).toBe(digest(0));

		});

	});

});
