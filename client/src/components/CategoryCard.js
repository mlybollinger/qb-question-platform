import { Plus } from "lucide-react"
import { useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button"

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const CategoryCard = ({ name, questions, needs, numPackets }) => {
  const { tournamentId } = useParams();
  const navigate = useNavigate();
  
  const tossups = questions.filter((question) => question.questionType === "tossup");
  const bonuses = questions.filter((question) => question.questionType === "bonus");
  const parseAnswer = (text = "") => {
    return text.replace(/<\/?u>/g, "")
            .replace(/\*\*/g, "")
            .replace(/_/g, "")
  }
function getAnswer(question) {
  if (question.tossup) {
    return parseAnswer(question.tossup.answer);
  } else if (question.bonus) {
        return question.bonus.parts?.reduce((answerString, part, currentIndex) => {
          if (currentIndex < 2) {
            return answerString + parseAnswer(part.answer) + ' / ';
          } else {
            return answerString + parseAnswer(part.answer);
          }
    }, "")
  }
  return "";
}
  

  return <Card className="p-4 gap-8">
    <CardHeader>
      <CardTitle><div className="flex w-full justify-between">
        <span>{name}</span><span>{`${questions.length} / ${needs * numPackets}`}</span></div></CardTitle>
    </CardHeader>
    <CardContent>
      <div className="flex flex-col w-full gap-4">
        <div className="group flex items-center gap-2">
          <span>Tossups: {tossups.map((tossup) => <Button key={tossup.id} onClick={() => navigate(`/tournament/${tournamentId}/editor/${tossup.id}`)}>{getAnswer(tossup)}</Button>)}</span>
          <span className="flex items-center gap-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-50 whitespace-nowrap">
            <Plus className="size-4" /> Claim tossup
          </span>
        </div>
        <div className="group flex items-center gap-2">
          <span>Bonuses: {bonuses.map((bonus) => <Button key={bonus.id} onClick={() => navigate(`/tournament/${tournamentId}/editor/${bonus.id}`)}>{getAnswer(bonus)}</Button>)}</span>
          <span className="flex items-center gap-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-50 whitespace-nowrap">
            <Plus className="size-4" /> Claim bonus
          </span>
        </div>
      </div>
      
    </CardContent>
  </Card>
}