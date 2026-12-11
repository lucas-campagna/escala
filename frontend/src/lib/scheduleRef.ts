// Schedule Reference utilities for composite Tipo:YYYY-MM-DD format
// AC-8: Movement references must use Tipo:YYYY-MM-DD format

import type { ScheduleRef, EscalaItem } from './types';

/**
 * Creates a composite schedule reference string: "Tipo:YYYY-MM-DD"
 * Handles event types that may contain colons by only splitting on the last colon
 */
export function createScheduleRef(tipo: string, data: string): string {
  return `${tipo}:${data}`;
}

/**
 * Parses a composite schedule reference string into Tipo and Data
 * Splits on the LAST colon to handle event types containing colons
 */
export function parseScheduleRef(ref: string): ScheduleRef | null {
  if (!ref || !ref.includes(':')) return null;
  
  const lastColonIndex = ref.lastIndexOf(':');
  const tipo = ref.substring(0, lastColonIndex);
  const data = ref.substring(lastColonIndex + 1);
  
  // Validate date format YYYY-MM-DD
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return null;
  }
  
  return { Tipo: tipo, Data: data };
}

/**
 * Creates a schedule reference from an EscalaItem
 */
export function scheduleRefFromEscala(item: EscalaItem): string {
  return createScheduleRef(item.Tipo, item.Data);
}

/**
 * Finds an EscalaItem by its composite reference
 */
export function findEscalaByRef(items: EscalaItem[], ref: string): EscalaItem | undefined {
  const parsed = parseScheduleRef(ref);
  if (!parsed) return undefined;
  
  return items.find(item => 
    item.Tipo === parsed.Tipo && item.Data === parsed.Data
  );
}

/**
 * Formats a schedule reference for display
 */
export function formatScheduleRef(ref: string): string {
  const parsed = parseScheduleRef(ref);
  if (!parsed) return ref;
  
  // Format date as DD/MM/YYYY for display
  const [year, month, day] = parsed.Data.split('-');
  return `${parsed.Tipo} - ${day}/${month}/${year}`;
}

/**
 * Gets available destinations for movement requests
 * Excludes the origin and any dates where the member is already scheduled
 */
export function getAvailableDestinos(
  escalaItems: EscalaItem[], 
  origemRef: string,
  usuarioNome: string
): ScheduleRef[] {
  const origem = parseScheduleRef(origemRef);
  if (!origem) return [];
  
  return escalaItems
    .filter(item => {
      // Exclude the origin itself
      if (item.Tipo === origem.Tipo && item.Data === origem.Data) return false;
      
      // Exclude dates where member is already scheduled (any slot)
      const slots = [item['Mulher 1'], item['Mulher 2'], item['Homem 1'], item['Homem 2']];
      if (slots.some(slot => slot?.trim().toLowerCase() === usuarioNome.toLowerCase())) {
        return false;
      }
      
      return true;
    })
    .map(item => ({ Tipo: item.Tipo, Data: item.Data }));
}

/**
 * Validates that an origem reference corresponds to an assignment belonging to the member
 */
export function validateOrigemOwnership(
  escalaItems: EscalaItem[],
  origemRef: string,
  usuarioNome: string
): boolean {
  const item = findEscalaByRef(escalaItems, origemRef);
  if (!item) return false;
  
  const slots = [item['Mulher 1'], item['Mulher 2'], item['Homem 1'], item['Homem 2']];
  return slots.some(slot => slot?.trim().toLowerCase() === usuarioNome.toLowerCase());
}