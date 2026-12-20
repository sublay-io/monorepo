import { useEffect, useRef, useState } from "react";
import _ from "lodash";

import { Entity } from "../../interfaces/models/Entity";
import { handleError } from "../../utils/handleError";

export interface UseInfusedDataProps {
  entities: Entity[];
  infuseData?: (foreignId: string) => Promise<Record<string, any> | null>;
}

const useInfusedData = ({ entities, infuseData }: UseInfusedDataProps): (Entity & { infusion: Record<string, any> })[] => {
  const [infusedEntities, setInfusedEntities] = useState<
    (Entity & { infusion: Record<string, any> })[]
  >([]);
  const detailsCache = useRef<Record<string, Record<string, any>>>({});

  // Cache the previous entities to detect actual changes
  const previousEntities = useRef<Entity[]>([]);

  // Only the newest run may set state, so a slow lookup for an older list
  // can't overwrite a newer one.
  const latestRun = useRef(0);

  useEffect(() => {
    // Nothing to infuse: clear what an earlier list left behind.
    if (!infuseData || !entities.length) {
      latestRun.current++;
      previousEntities.current = [];
      setInfusedEntities((current) => (current.length ? [] : current));
      return;
    }

    if (_.isEqual(previousEntities.current, entities)) return;
    previousEntities.current = entities;

    const run = ++latestRun.current;

    const infuseEntity = async (entity: Entity) => {
      if (!entity.foreignId) return { ...entity, infusion: {} };

      const cached = detailsCache.current[entity.foreignId];
      if (cached) return { ...entity, infusion: { ...cached } };

      try {
        const details = await infuseData(entity.foreignId);
        if (!details) return { ...entity, infusion: {} };

        detailsCache.current[entity.foreignId] = details;
        return { ...entity, infusion: { ...details } };
      } catch (err) {
        // One failed lookup must not hold back the other entities. It isn't
        // cached, so the next change to the list tries it again.
        handleError(err, "Failed to infuse entity details: ");
        return { ...entity, infusion: {} };
      }
    };

    Promise.all(entities.map(infuseEntity)).then((infused) => {
      if (run === latestRun.current) setInfusedEntities(infused);
    });
  }, [entities, infuseData]);

  return infusedEntities;
};

export default useInfusedData;
