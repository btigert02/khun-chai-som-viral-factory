import { IngredientManager } from "@/components/ingredients/ingredient-manager";
import { PageHeader, SetupNotice } from "@/components/page-parts";
import { listIngredients } from "@/lib/queries";
import type { MasterIngredient } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function IngredientsPage() {
  let ingredients: MasterIngredient[];
  try {
    ingredients = await listIngredients();
  } catch (e) {
    return (
      <>
        <PageHeader title="คลังตัวละคร Master Ingredients" />
        <SetupNotice message={errorMessage(e)} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="คลังตัวละคร Master Ingredients"
        description="ภาพต้นแบบคุณชายส้ม (แมวส้มผูกหูกระต่ายแดง) แนวตั้ง 9:16 สำหรับใช้เป็น Ingredient ใน Google Flow"
      />
      <IngredientManager ingredients={ingredients} />
    </>
  );
}
