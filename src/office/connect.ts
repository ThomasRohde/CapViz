import type { SheetReading, ColumnReading } from "../model/reading.js"
import type { ModelInput } from '../model/types.js'
export const lookupWords = (_: unknown): ReadonlySet<string> => new Set()
export const connect = ({ model }: { model: ModelInput; [k: string]: unknown }) => ({ model, sheets: [] as SheetReading[], columns: [] as ColumnReading[] })
