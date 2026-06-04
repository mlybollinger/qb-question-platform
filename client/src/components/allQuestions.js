
import { useEffect, useState } from "react";
import { getTournamentCategoryTree } from "../lib/api";
import { useParams } from 'react-router';
import QuestionRow from "./questionRow";


function totalSlots(subcat) {
  return 14 * subcat.tournamentCategories?.reduce((sum, c) => sum + c.numTossups + c.numBonuses, 0) || 0;
}

export default function AllQuestions() {
  const [categoryTree, setCategoryTree] = useState([]);
  const { tournamentId } = useParams();

  useEffect(() => {
    getTournamentCategoryTree(tournamentId).then(setCategoryTree).catch(console.error);
  }, []);


  

  return (
    <div>
      <h2>All Questions</h2>
      <div className="flex max-w-[1750px] overflow-x-auto">
        <table className="table-auto border-collapse">
          <tbody>
            {categoryTree.children?.map((cat) => (
              <>
                <tr key={`${cat.name}-${cat.id}`}>
                  <td className="separator font-bold border-b-2 border-stroke mt-3" colSpan={100}>
                    {cat.name}
                  </td>
                </tr>
                {(cat.children?.length ? cat.children : [cat]).map((subcat) => {
                  const slots = totalSlots(subcat);
                  const tossups = subcat.questions?.filter((question) => question.tossup) || [];
                  const bonuses = subcat.questions?.filter((question) => question.bonus) || [];
                  return (<>
                    <tr key={`${subcat.name}-${subcat.id}`} className="table-row">
                      <th rowspan="2" className="bg-[whitesmoke] w-[70px]">{cat.children?.length ? subcat.name : ""}</th>
                      <QuestionRow slots={slots / 2} questions={tossups} tournamentId={tournamentId}></QuestionRow>
                    </tr>
                    <tr className="table-row"> 
                    <QuestionRow slots={slots / 2} questions={bonuses} tournamentId={tournamentId}></QuestionRow>
                    </tr>
                    
                   </>
                  );
                })}
              </>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
