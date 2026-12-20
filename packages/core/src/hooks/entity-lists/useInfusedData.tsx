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
  // Loaded records by `foreignId`, with the run that loaded each.
  const detailsCache = useRef(
    new Map<string, { details: Record<string, any>; run: number }>(),
  );

  // Cache the previous entities to detect actual changes
  const previousEntities = useRef<Entity[]>([]);

  // Runs are numbered so a slow one can't overwrite the result of a newer one.
  const latestRun = useRef(0);
  const appliedRun = useRef(0);

  useEffect(() => {
    // Nothing to infuse: clear what an earlier list left behind.
    if (!infuseData || !entities.length) {
      appliedRun.current = latestRun.current;
      previousEntities.current = [];
      setInfusedEntities((current) => (current.length ? [] : current));
      return;
    }

    if (_.isEqual(previousEntities.current, entities)) return;
    previousEntities.current = entities;

    const run = ++latestRun.current;

    const infuseEntity = async (entity: Entity) => {
      if (!entity.foreignId) return { ...entity, infusion: {} };

      const cached = detailsCache.current.get(entity.foreignId);
      if (cached) return { ...entity, infusion: { ...cached.details } };

      try {
        const details = await infuseData(entity.foreignId);
        if (!details) return { ...entity, infusion: {} };

        // A slow lookup must not replace what a newer run loaded.
        const loaded = detailsCache.current.get(entity.foreignId);
        if (!loaded || loaded.run <= run) {
          detailsCache.current.set(entity.foreignId, { details, run });
        }
        return { ...entity, infusion: { ...details } };
      } catch (err) {
        // One failed lookup must not hold back the other entities. It isn't
        // cached, so the next change to the list tries it again.
        handleError(err, "Failed to infuse entity details: ");
        return { ...entity, infusion: {} };
      }
    };

    Promise.all(entities.map(infuseEntity)).then((infused) => {
      if (run <= appliedRun.current) return;
      // An older run still counts while the current list only adds to its own,
      // so a slow next page doesn't hold back the pages before it.
      const current = previousEntities.current;
      if (!entities.every((entity, i) => entity.id === current[i]?.id)) return;
      appliedRun.current = run;
      setInfusedEntities(infused);
    });
  }, [entities, infuseData]);

  return infusedEntities;
};

export default useInfusedData;
