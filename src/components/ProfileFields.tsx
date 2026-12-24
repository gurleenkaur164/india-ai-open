"use client";

export const CITY_LIST = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
export const ALLERGEN_LIST = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];
export const DIET_LIST: [string, string][] = [
  ["veg", "Vegetarian"],
  ["jain", "Jain"],
  ["eggetarian", "Eggetarian"],
  ["nonveg", "Non veg"],
];

export interface ProfileValue {
  name?: string;
  diet: string;
  allergens: string[];
  city: string;
  address?: string;
  budget: number;
}

export function ProfileFields({ value, onChange }: { value: ProfileValue; onChange: (v: ProfileValue) => void }) {
  const toggle = (a: string) => onChange({ ...value, allergens: value.allergens.includes(a) ? value.allergens.filter((x) => x !== a) : [...value.allergens, a] });
  return (
    <div className="fields">
      <fieldset>
        <legend>What do you eat?</legend>
        <div className="pills">
          {DIET_LIST.map(([k, label]) => (
            <label key={k} className={value.diet === k ? "pill on" : "pill"}>
              <input type="radio" name="diet" value={k} checked={value.diet === k} onChange={() => onChange({ ...value, diet: k })} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Allergies Genie must never ignore</legend>
        <div className="pills">
          {ALLERGEN_LIST.map((a) => (
            <label key={a} className={value.allergens.includes(a) ? "pill warn on" : "pill warn"}>
              <input type="checkbox" checked={value.allergens.includes(a)} onChange={() => toggle(a)} />
              {a.replace("_", " ")}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="row2">
        <label className="field">
          City
          <select value={value.city} onChange={(e) => onChange({ ...value, city: e.target.value })}>
            {CITY_LIST.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Usual budget per order (₹)
          <input type="number" min={50} max={100000} value={value.budget} onChange={(e) => onChange({ ...value, budget: Number(e.target.value) })} />
        </label>
      </div>
      <label className="field">
        Delivery address
        <input value={value.address ?? ""} placeholder="Flat, street, area" onChange={(e) => onChange({ ...value, address: e.target.value })} />
      </label>
    </div>
  );
}
