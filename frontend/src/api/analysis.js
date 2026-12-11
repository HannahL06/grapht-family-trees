import client from './client'

/**
 * How person B is related to person A (labels say what B is to A):
 * { person_a: {id, name}, person_b: {id, name}, paths: [{ancestor_id, ancestor_name,
 * label, depth_a, depth_b, route_count, edges: [[parent_id, child_id], ...]}] }.
 * `paths` is empty when they share no ancestor.
 */
export async function getRelationshipPath(treeId, personA, personB) {
  const { data } = await client.get(`/trees/${treeId}/relationship-path`, {
    params: { person_a: personA, person_b: personB },
  })
  return data
}
