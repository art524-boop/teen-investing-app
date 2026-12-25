// The teen's real garden as a still picture (parent Home). Loaded after the page, so Home stays light.
import type { TeenLite } from '../lib/familyData'
import { sydneyTime } from './model'
import { gardenStill } from './postcard'
import { useGardenModel } from './useGardenModel'

export default function GardenStill({ teen, label }: { teen: TeenLite; label: string }) {
  const { model } = useGardenModel(teen)
  return model ? <img className="garden small" src={gardenStill(model, sydneyTime(new Date()))} alt={label} /> : <div className="garden small still-wait" />
}
