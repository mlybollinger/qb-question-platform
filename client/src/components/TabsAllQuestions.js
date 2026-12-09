import { Tabs, TabsList, TabsContent, TabsTrigger } from "@/components/ui/tabs"
import { CategoryCard } from "@/components/CategoryCard";

import { useCallback, useEffect, useState } from "react";
import { getTournament, getTournamentCategoryTree } from "../lib/api";
import { useParams } from 'react-router';

export default function AllQuestions() {
  const [categoryTree, setCategoryTree] = useState([]);
  const { tournamentId } = useParams();

  const [isLoading, setIsLoading] = useState(true);
  const [numPackets, setNumPackets] = useState(0);
  const [error, setError] = useState(null);

  const tabNames = categoryTree.children?.map((child) => child.name);


  const fetchData = useCallback(async () => {
      try {
        const [tree, tournament] = await Promise.all([
          getTournamentCategoryTree(tournamentId),
          getTournament(tournamentId),
        ]);
        setNumPackets(tournament.numberOfPackets ?? 0);
        setCategoryTree(tree);
      } catch (err) {
        console.error(err)
        setError(err)
      } finally {
        setIsLoading(false)
      }
  }, [tournamentId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (isLoading) return <div>Loading...</div>;
  if (error) return <div>Failed to load questions.</div>;

  {
    return (
    <div>
      <h2>All Questions</h2>
      
      <Tabs defaultValue={tabNames?.[0]} className="flex flex-col gap-6"> 
        <TabsList>
          {tabNames?.map((tabName) => {
            return <TabsTrigger
              key={tabName}
              value={tabName}
              className="cursor-pointer px-3 data-[state=active]:bg-primary-light data-[state=active]:text-primary data-[state=active]:font-semibold data-[state=active]:shadow-sm"
            >
              {tabName}
            </TabsTrigger>
          })}
        </TabsList>
       
        
        {tabNames?.map((tabName, index) => {
          return <TabsContent key={tabName} value={tabName}>
            <div className="flex w-2/3 flex-col gap-3 ">
            {categoryTree.children?.[index].children?.map((subcat) => {
              return <CategoryCard categoryId={subcat.id} onClaimed={fetchData} numPackets={numPackets} key={subcat.id ?? subcat.name} name={subcat.name} questions={subcat.questions ?? []} needs={(subcat.tournamentCategories?.[0]?.numTossups ?? 0) + (subcat.tournamentCategories?.[0]?.numBonuses ?? 0)}></CategoryCard>
            })}
            </div>
          </TabsContent>
        })}
      </Tabs>
    </div>
  )
}
}