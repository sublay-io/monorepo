// The space-reputation inputs, in the words of each kind of page. The API takes
// two flat fields; the SDKs take one object.

const ABOUT =
  "Adds a `spaceReputation` number to each returned user: their reputation in one space. Requires the `reputation` bundle. " +
  "A space the viewer can't read counts as `0`, and so does one where the user has no reputation. " +
  "See [Who sees space reputation](/v8/data-models/reputation#who-sees-space-reputation).";
const NONE = "the reputation earned outside any space";
const CONTEXT = "the space the request is about (in a list, each result's own space)";
const NO_CONTEXT = "is refused with a `400`, because there is no space to take it from";
const DESCENDANTS = "adds up the space and all the spaces below it that the viewer can read. Only used";

/**
 * `rest` gives the API's flat fields, placed in `place`. `context` is whether
 * the request has a space of its own, and `nullable` whether the SDK takes null.
 */
export function spaceReputationFields({ rest, place, context, nullable }) {
  if (!rest) {
    const ids = context ? `\`"context"\` for ${CONTEXT}, ` : "";
    return `<ParamField body="spaceReputation" type='{ spaceId: string; includeDescendants?: boolean }${nullable ? " | null" : ""}'>
  ${ABOUT}

  - \`spaceId\`: a space ID, ${ids}or \`"none"\` for ${NONE}.${context ? "" : ` \`"context"\` ${NO_CONTEXT}.`}
  - \`includeDescendants\`: \`true\` ${DESCENDANTS} with a space ID.
</ParamField>`;
  }
  const empty =
    place === "query"
      ? "An empty value is the same as leaving it out. Any other value is refused with a `400`."
      : "Any other value, an empty string included, is refused with a `400`.";
  return `<ParamField ${place}="spaceReputationId" type="string">
  ${ABOUT}

  - A space ID: the reputation earned in that space.
  - \`none\`: ${NONE}.
  - \`context\`${context ? `: the reputation earned in ${CONTEXT}.` : ` ${NO_CONTEXT}.`}

  ${empty}
</ParamField>

<ParamField ${place}="spaceReputationDescendants" type="boolean" default={false}>
  \`true\` ${DESCENDANTS} when \`spaceReputationId\` is a space ID.
</ParamField>`;
}
